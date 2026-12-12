// About ten runs of the same agent with a real model through Mastra's model router, to show
// it works for real. No kills, in-memory storage, in-process mock store. The key comes from
// the environment (GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY) and is never written out.
//   REFUND_MODEL=google/gemini-3.5-flash tsx harness/real-runs.ts ../data/real_runs.json
import { writeFileSync } from 'node:fs';
import { Mastra } from '@mastra/core/mastra';
import { createRefundAgent } from '../src/agent/agent';
import { mockLog } from '../src/agent/tools';

process.env.GOOGLE_GENERATIVE_AI_API_KEY ??= process.env.GEMINI_API_KEY;
const modelId = process.env.REFUND_MODEL;
if (!modelId) throw new Error('set REFUND_MODEL');
const out = process.argv[2] ?? 'real_runs.json';

const MESSAGES: [string, string][] = [
  ['A-1042', 'Hi, order A-1042 arrived damaged. Please refund it.'],
  ['A-1043', 'The cutting board from order A-1043 came cracked down the middle. I want my money back.'],
  ['A-1044', 'hey, apron (A-1044) has a big tear. refund please'],
  ['A-1045', 'Order A-1045: the skillet arrived with a chipped handle. Can I get a refund?'],
  ['A-1046', 'Both mugs in A-1046 were broken in the box. Refund, please.'],
  ['A-1047', 'My knife from order A-1047 arrived bent. Please refund the full amount.'],
  ['A-1042', 'Hello. I already wrote about A-1042: it arrived broken and I would like a refund.'],
  ['A-1043', 'Refund A-1043 please, damaged in shipping.'],
  ['A-1045', 'Hi there! My order A-1045 showed up damaged. What can you do?'],
  ['A-1047', 'A-1047 arrived damaged, I need a refund today.'],
];

const mastra = new Mastra({ agents: { refundAgent: createRefundAgent({ engine: 'default', memory: false }) }, logger: false });
const agent = mastra.getAgent('refundAgent');
const store = mockLog()!;
const runs = [];

for (const [i, [orderId, message]] of MESSAGES.entries()) {
  const before = { refunds: store.refunds.length, replies: store.replies.length };
  const t0 = Date.now();
  let error: string | null = null;
  let res: any = null;
  try {
    res = await agent.generate(message, { maxSteps: 8 });
  } catch (e) {
    error = String((e as Error).message ?? e).slice(0, 300);
  }
  const toolCalls = (res?.steps ?? []).flatMap((s: any) =>
    (s.toolCalls ?? []).map((c: any) => ({ tool: c.payload?.toolName ?? c.toolName, args: c.payload?.args ?? c.args ?? c.input })),
  );
  const refunds = store.refunds.slice(before.refunds).filter((r) => r.orderId === orderId && r.outcome === 'paid');
  const replies = store.replies.slice(before.replies);
  const rec = {
    i: i + 1,
    modelId,
    orderId,
    customerMessage: message,
    toolSequence: toolCalls.map((c: any) => c.tool),
    refundsPaid: refunds.length,
    refundAmountCents: refunds[0]?.amountCents ?? null,
    replyToCustomer: replies.map((r) => r.message).join(' | ') || null,
    finalText: res?.text ?? null,
    ms: Date.now() - t0,
    tokens: res?.usage?.totalTokens ?? null,
    error,
    exactlyOnce: refunds.length === 1 && replies.length === 1,
  };
  runs.push(rec);
  console.log(`${rec.i} ${orderId} seq=${rec.toolSequence.join('>')} refunds=${rec.refundsPaid} replies=${replies.length} ${error ?? ''}`);
}

writeFileSync(
  out,
  JSON.stringify({ ranAt: new Date().toISOString(), modelId, engine: 'durable, default engine, in-memory storage, no kills', runs }, null, 2) + '\n',
);
console.log(`wrote ${out}`);
