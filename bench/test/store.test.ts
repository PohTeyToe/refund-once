// The mock payment service's idempotency keys follow Stripe's published rules:
// https://docs.stripe.com/api/idempotent_requests and https://docs.stripe.com/error-low-level
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore, KEY_TTL_MS, KeyError } from '../src/agent/store';

const request = { orderId: 'A-1045', amountCents: 5500, toolCallId: 'call_1', idempotencyKey: 'k1' };
const paid = (s: ReturnType<typeof createStore>) => s.refunds.filter((r) => r.outcome === 'paid').length;

test('a repeated key returns the first refund', () => {
  const s = createStore();
  assert.equal(s.refund(request).refundId, s.refund(request).refundId);
  assert.equal(paid(s), 1);
});

test('a repeated key with another amount is refused, not paid', () => {
  const s = createStore();
  s.refund(request);
  assert.throws(() => s.refund({ ...request, amountCents: 100 }), (e) => e instanceof KeyError && e.status === 400);
  assert.equal(paid(s), 1);
});

test('a key is forgotten after 24 hours, and the same request then pays again', () => {
  let now = 0;
  const s = createStore(() => now);
  s.refund(request);
  now = KEY_TTL_MS - 1;
  s.refund(request);
  assert.equal(paid(s), 1);
  now = KEY_TTL_MS;
  assert.equal(s.findByKey('k1'), null);
  s.refund(request);
  assert.equal(paid(s), 2);
  assert.ok(s.findByOrder('A-1045'), 'the order still shows its refund');
});

test('a key whose first request is still running answers 409', async () => {
  const s = createStore();
  const first = s.refundSlowly(request, 20);
  await assert.rejects(s.refundSlowly(request, 0), (e) => e instanceof KeyError && e.status === 409);
  await first;
  assert.equal((await s.refundSlowly(request, 0)).record.outcome, 'replayed');
  assert.equal(paid(s), 1);
});

test('without a key every request is paid', () => {
  const s = createStore();
  s.refund({ ...request, idempotencyKey: null });
  s.refund({ ...request, idempotencyKey: null });
  assert.equal(paid(s), 2);
});
