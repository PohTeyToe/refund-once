// One worker for harness/cases.ts: a process that runs issue_refund when told to, on the arm in
// BENCH_ARM. CLOCK_OFFSET_MS makes its clock wrong.
import { issueRefund } from '../src/agent/refund';

const offset = Number(process.env.CLOCK_OFFSET_MS ?? 0);
if (offset) {
  const real = Date.now;
  Date.now = () => real() + offset;
}
process.on('message', async ({ n, orderId, amountCents, toolCallId }: any) => {
  const answer = await issueRefund(orderId, amountCents, { toolCallId, threadId: orderId }).catch((e) => ({ status: 'error', note: String(e.message) }));
  process.send!({ n, answer });
});
process.send!('ready');
