// The deployed agent answers visitors' own messages, so it meets orders the bench never used.
// These branches are never reached in the bench (every bench order exists and its store runs
// over HTTP), so they leave the bench numbers alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide } from '../src/agent/scripted-model';

const user = (text: string) => ({ role: 'user', content: text });
const result = (toolName: string, value: unknown) => ({
  role: 'tool',
  content: [{ type: 'tool-result', toolName, output: { type: 'json', value } }],
});

test('an unknown order gets a reply asking for the number, and no refund', () => {
  const d = decide([user('refund Z-9999 please'), result('lookup_order', { found: false, orderId: 'Z-9999' })] as any);
  assert.equal(d.kind, 'tool');
  assert.equal(d.kind === 'tool' && d.toolName, 'reply');
  assert.match(d.kind === 'tool' ? String(d.input.message) : '', /couldn't find order Z-9999/);
});

test('an order the deployed store already refunded is answered, not paid again', () => {
  const d = decide([
    user('refund A-1047'),
    result('lookup_order', { found: true, orderId: 'A-1047', amountCents: 12900 }),
    result('issue_refund', { status: 'already_refunded', refundId: 're_1', amountCents: 12900 }),
  ] as any);
  assert.equal(d.kind === 'tool' && d.toolName, 'reply');
  assert.match(d.kind === 'tool' ? String(d.input.message) : '', /already refunded/);
});

test('a known order still goes lookup, refund, reply', () => {
  const d = decide([user('refund A-1045'), result('lookup_order', { found: true, orderId: 'A-1045', amountCents: 5500 })] as any);
  assert.equal(d.kind === 'tool' && d.toolName, 'issue_refund');
});

test('two concurrent refunds of one order in the deployed store pay once', async () => {
  delete process.env.STORE_URL;
  const { issueRefund, mockLog } = await import('../src/agent/tools');
  const run = () => (issueRefund as any).execute({ orderId: 'A-1047', amountCents: 12900, reason: 'x' }, { agent: { toolCallId: `call_${Math.random()}` } });
  const [a, b] = await Promise.all([run(), run()]);
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, ['already_refunded', 'refunded']);
  assert.equal(mockLog()!.refunds.filter((r) => r.orderId === 'A-1047' && r.outcome === 'paid').length, 1);
});
