// The refund agent on LangGraph.js: a model node and a tools node, PostgresSaver, default durability
// ("async") unless LANGGRAPH_DURABILITY says otherwise. One process, killed and restarted by the harness.
//
// LangGraph has no recovery on boot, so this file has the usual bit of glue: a jobs table written
// before the graph is invoked, and on boot every job without an end is invoked again. invoke(null)
// continues from the last checkpoint; a thread with no checkpoint yet starts over from its message.
import { createServer } from 'node:http';
import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { END, MessagesAnnotation, START, StateGraph } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import pg from 'pg';
import { z } from 'zod';
import { issueRefund, lookupOrder, sendReply, type Call } from '../../src/agent/refund';
import { respond, type Msg } from '../../src/agent/scripted-model';

const durability = (process.env.LANGGRAPH_DURABILITY ?? 'async') as 'async' | 'sync';
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
const checkpointer = PostgresSaver.fromConnString(process.env.DATABASE_URL!);
await checkpointer.setup();
await db.query('create table if not exists jobs (thread text primary key, message text not null, final_text text)');

/** LangChain messages to the prompt shape the scripted model reads. */
const prompt = (messages: BaseMessage[]): Msg[] =>
  messages.map((m) =>
    ToolMessage.isInstance(m)
      ? { role: 'tool', content: [{ type: 'tool-result', toolName: m.name, output: { value: JSON.parse(m.content as string) } }] }
      : { role: HumanMessage.isInstance(m) ? 'user' : 'assistant', content: m.content as string },
  );

async function model({ messages }: typeof MessagesAnnotation.State) {
  const { d, id } = await respond(prompt(messages));
  return {
    messages: [d.kind === 'tool' ? new AIMessage({ content: '', tool_calls: [{ id, name: d.toolName, args: d.input }] }) : new AIMessage(d.text)],
  };
}

const callOf = (config: any): Call => ({ toolCallId: config.toolCall?.id ?? null, threadId: config.configurable?.thread_id });
const tools = [
  tool(({ orderId }, config) => lookupOrder(orderId, callOf(config)), { name: 'lookup_order', schema: z.object({ orderId: z.string() }) }),
  tool(({ orderId, amountCents }, config) => issueRefund(orderId, amountCents, callOf(config)), {
    name: 'issue_refund',
    schema: z.object({ orderId: z.string(), amountCents: z.number().int(), reason: z.string() }),
  }),
  tool(({ orderId, message }, config) => sendReply(orderId, message, callOf(config)), {
    name: 'reply',
    schema: z.object({ orderId: z.string(), message: z.string() }),
  }),
];

const graph = new StateGraph(MessagesAnnotation)
  .addNode('model', model)
  .addNode('tools', new ToolNode(tools))
  .addEdge(START, 'model')
  .addConditionalEdges('model', ({ messages }) => ((messages.at(-1) as AIMessage).tool_calls?.length ? 'tools' : END))
  .addEdge('tools', 'model')
  .compile({ checkpointer });

async function run(thread: string, message: string, resume: boolean) {
  const config = { configurable: { thread_id: thread }, durability };
  const saved = resume && (await checkpointer.getTuple(config));
  const out = await graph.invoke(saved ? null : { messages: [new HumanMessage(message)] }, config);
  await db.query('update jobs set final_text = $2 where thread = $1', [thread, out.messages.at(-1)!.content]);
}

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x');
  if (url.pathname === '/run') {
    let s = '';
    for await (const c of req) s += c;
    const { messages, memory } = JSON.parse(s);
    await db.query('insert into jobs (thread, message) values ($1, $2)', [memory.thread, messages[0].content]);
    await run(memory.thread, messages[0].content, false);
  }
  if (url.pathname === '/final') {
    const { rows } = await db.query('select final_text from jobs where thread = $1', [url.searchParams.get('thread')]);
    return res.end(JSON.stringify({ text: rows[0]?.final_text ?? null }));
  }
  res.end('ok');
}).listen(Number(process.env.PORT));

const { rows } = await db.query('select thread, message from jobs where final_text is null');
for (const j of rows) run(j.thread, j.message, true).catch((e) => console.error(`resume ${j.thread}:`, e));
