// One worker for harness/cases.ts: a process that runs issue_refund when told to, on the arm in
// BENCH_ARM.
import { issueRefund } from '../src/agent/refund';

process.on('message', async ({ n, orderId, amountCents, toolCallId }: any) => {
  const answer = await issueRefund(orderId, amountCents, { toolCallId, threadId: orderId }).catch((e) => ({ status: 'error', note: String(e.message) }));
  process.send!({ n, answer });
});
process.send!('ready');
