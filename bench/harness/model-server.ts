// The scripted model as a local server that speaks OpenAI's Chat Completions format, so CrewAI,
// Pydantic AI, the Agents SDK and the AI SDK each call it through their own normal client. The answers
// come from the same decide() the other frameworks use in process. No real model is ever called.
//
// It is never killed, like a provider. The two kill points that sit in the model step (KM and K3) and
// the OLD copy of the saved state are asked of the harness, which kills the worker before it is answered.
import { createServer, type ServerResponse } from 'node:http';
import { respond, type Msg } from '../src/agent/scripted-model';

type ToolCall = { id: string; function: { name: string } };
type ChatMessage = { role: string; content?: string | { text?: string }[] | null; tool_calls?: ToolCall[]; tool_call_id?: string };

const text = (c: ChatMessage['content']) => (typeof c === 'string' ? c : (c ?? []).map((p) => p.text ?? '').join(' '));

/** Chat messages to the prompt shape decide() reads. A tool message that isn't JSON is no result: CrewAI
 *  sends one after a crash that says the call was interrupted and to call the tool again if needed. */
export function toPrompt(messages: ChatMessage[]): Msg[] {
  const names = new Map(messages.flatMap((m) => m.tool_calls ?? []).map((c) => [c.id, c.function.name]));
  return messages.flatMap((m): Msg[] => {
    if (m.role === 'user') return [{ role: 'user', content: text(m.content) }];
    if (m.role !== 'tool') return [];
    try {
      const value = JSON.parse(text(m.content));
      return [{ role: 'tool', content: [{ type: 'tool-result', toolName: names.get(m.tool_call_id!), output: { value } }] }];
    } catch {
      return [];
    }
  });
}

const base = () => ({ id: `chatcmpl-${Date.now()}`, created: Math.floor(Date.now() / 1000), model: 'refund-script' });
const usage = { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 };

function answer(res: ServerResponse, message: Record<string, unknown>, finish_reason: string, stream: boolean) {
  if (!stream) {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ...base(), object: 'chat.completion', choices: [{ index: 0, message, finish_reason }], usage }));
  }
  const chunk = (delta: unknown, finish: string | null) =>
    `data: ${JSON.stringify({ ...base(), object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: finish }], ...(finish ? { usage } : {}) })}\n\n`;
  const calls = (message.tool_calls as object[] | undefined)?.map((c, index) => ({ index, ...c }));
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.end(chunk({ ...message, ...(calls ? { tool_calls: calls } : {}) }, null) + chunk({}, finish_reason) + 'data: [DONE]\n\n');
}

if (process.env.MODEL_PORT)
  createServer(async (req, res) => {
    let s = '';
    for await (const c of req) s += c;
    try {
      const { messages, stream } = JSON.parse(s);
      const { d, id } = await respond(toPrompt(messages));
      if (d.kind === 'text') return answer(res, { role: 'assistant', content: d.text }, 'stop', stream);
      const call = { id, type: 'function', function: { name: d.toolName, arguments: JSON.stringify(d.input) } };
      answer(res, { role: 'assistant', content: null, tool_calls: [call] }, 'tool_calls', stream);
    } catch {
      res.destroy(); // the worker that asked is dead
    }
  }).listen(Number(process.env.MODEL_PORT));
