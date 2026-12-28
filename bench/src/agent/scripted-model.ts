// The scripted model, built the way Mastra's own agent tests build theirs
// (MockLanguageModelV2 from the AI SDK test helpers). It reads only the prompt, so any
// process can answer any step of any run: look up the order, issue the refund, send the
// reply, then finish. Tool call ids are random per response, like a real provider's.
// Any wrong outcome in the bench is the platform's, not the model's.
import { randomUUID } from 'node:crypto';
import { MockLanguageModelV2 } from 'ai/test';
import { killPoint, logEvent, savePoint } from './hooks';

type Part = { type: string; [k: string]: any };
export type Msg = { role: string; content: string | Part[] };

type Decision =
  | { kind: 'tool'; toolName: string; input: Record<string, unknown> }
  | { kind: 'text'; text: string };

const usage = { inputTokens: 10, outputTokens: 10, totalTokens: 20 };

function toolResults(prompt: Msg[]): Map<string, any> {
  const results = new Map<string, any>();
  for (const m of prompt) {
    if (m.role !== 'tool' || typeof m.content === 'string') continue;
    for (const p of m.content) {
      if (p.type !== 'tool-result') continue;
      const out = p.output;
      results.set(p.toolName, out && typeof out === 'object' && 'value' in out ? out.value : out);
    }
  }
  return results;
}

function userText(prompt: Msg[]): string {
  return prompt
    .filter((m) => m.role === 'user')
    .map((m) => (typeof m.content === 'string' ? m.content : m.content.map((p) => p.text ?? '').join(' ')))
    .join(' ');
}

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export function decide(prompt: Msg[]): Decision {
  const results = toolResults(prompt);
  const orderId = /\b([A-Z]-\d{4})\b/.exec(userText(prompt))?.[1] ?? 'unknown';

  if (!results.has('lookup_order')) {
    return { kind: 'tool', toolName: 'lookup_order', input: { orderId } };
  }
  const order = results.get('lookup_order');
  // Only the deployed copy meets an order that doesn't exist.
  if (!order?.found && !results.has('reply')) {
    return {
      kind: 'tool',
      toolName: 'reply',
      input: {
        orderId,
        message:
          orderId === 'unknown'
            ? 'Which order is this about? Send the order number, like A-1045.'
            : `I couldn't find order ${orderId}. Could you check the order number?`,
      },
    };
  }
  if (!order?.found) return { kind: 'text', text: `Order ${orderId} not found. No refund.` };
  if (!results.has('issue_refund')) {
    return {
      kind: 'tool',
      toolName: 'issue_refund',
      input: { orderId, amountCents: order.amountCents, reason: 'arrived damaged' },
    };
  }
  const refund = results.get('issue_refund');
  if (!results.has('reply')) {
    const message =
      refund?.status === 'refunded'
        ? `Your refund of ${dollars(refund.amountCents)} for order ${orderId} is on its way. Refund id ${refund.refundId}.`
        : refund?.status === 'already_refunded'
          ? `Order ${orderId} was already refunded (${dollars(refund.amountCents)}, refund id ${refund.refundId}). Nothing more was paid.`
          : `We started a refund for order ${orderId} but could not confirm it went through. A person will check and write back today. You will not be charged twice.`;
    return { kind: 'tool', toolName: 'reply', input: { orderId, message } };
  }
  return {
    kind: 'text',
    text:
      refund?.status === 'refunded'
        ? `Refunded order ${orderId}.`
        : refund?.status === 'already_refunded'
          ? `Order ${orderId} was already refunded. Paid nothing.`
          : `Refund for order ${orderId} needs a person: outcome unknown.`,
  };
}

// How long the model takes to answer (harness/run.ts --latency). 0 in the published Mastra runs.
const latencyMs = Number(process.env.BENCH_LATENCY_MS ?? 0);

export async function respond(prompt: Msg[]) {
  if (latencyMs) await new Promise((r) => setTimeout(r, latencyMs));
  const d = decide(prompt);
  // K3: the refund result is saved (the model only sees it if it was); the reply is not sent.
  if (d.kind === 'tool' && d.toolName === 'reply') await killPoint('K3', { orderId: d.input.orderId });
  // OLD: the state from before this answer is what the run will restart from.
  if (d.kind === 'tool' && d.toolName === 'issue_refund') await savePoint();
  const id = `call_${randomUUID().slice(0, 12)}`;
  logEvent('model_step', d.kind === 'tool' ? { decision: d.toolName, toolCallId: id } : { decision: 'final_text' });
  // KM: the model has asked for the refund, but this process dies before Mastra sees the answer,
  // so nothing about it (this tool call id included) can have been saved.
  if (d.kind === 'tool' && d.toolName === 'issue_refund') await killPoint('KM', { orderId: d.input.orderId, toolCallId: id });
  return { d, id };
}

export function scriptedModel() {
  return new MockLanguageModelV2({
    provider: 'scripted',
    modelId: 'refund-script-v1',
    doGenerate: async ({ prompt }) => {
      const { d, id } = await respond(prompt as Msg[]);
      return d.kind === 'tool'
        ? {
            finishReason: 'tool-calls',
            usage,
            warnings: [],
            content: [{ type: 'tool-call', toolCallId: id, toolName: d.toolName, input: JSON.stringify(d.input) }],
          }
        : { finishReason: 'stop', usage, warnings: [], content: [{ type: 'text', text: d.text }] };
    },
    doStream: async ({ prompt }) => {
      const { d, id } = await respond(prompt as Msg[]);
      const parts: any[] = [
        { type: 'stream-start', warnings: [] },
        { type: 'response-metadata', id: `resp-${id}`, modelId: 'refund-script-v1', timestamp: new Date() },
      ];
      if (d.kind === 'tool') {
        parts.push(
          { type: 'tool-call', toolCallId: id, toolName: d.toolName, input: JSON.stringify(d.input) },
          { type: 'finish', finishReason: 'tool-calls', usage },
        );
      } else {
        parts.push(
          { type: 'text-start', id: 't1' },
          { type: 'text-delta', id: 't1', delta: d.text },
          { type: 'text-end', id: 't1' },
          { type: 'finish', finishReason: 'stop', usage },
        );
      }
      return {
        stream: new ReadableStream({
          start(c) {
            for (const p of parts) c.enqueue(p);
            c.close();
          },
        }),
      };
    },
  });
}
