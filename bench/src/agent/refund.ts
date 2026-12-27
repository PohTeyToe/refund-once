// The three things the agent can do, with no framework in them: look up an order, refund it, reply.
// Mastra's tools (tools.ts) and the LangGraph and Temporal workers (../../others/) all call these, so
// every framework gets the same refund code, the same kill points and the same payment service.
//
// BENCH_ARM picks what stops a second refund:
//   unguarded  nothing.
//   key        the tool call id goes to the payment service as the idempotency key, as Mastra's docs show.
//   guarded    the same key, plus a ledger row per tool call in Postgres. The arm published on 1.89.0 and 1.91.0.
//   order      one refund per order: the key and the ledger row come from the order, and the payment
//              service is asked about the order before anything is paid.
import { blipPoint, killPoint, logEvent } from './hooks';
import { ledger, orderLedger } from './ledger';
import type { Order, RefundRecord } from './store';

export type Arm = 'unguarded' | 'key' | 'guarded' | 'order';
export type Call = { toolCallId: string | null; threadId?: string };
export type RefundResult =
  | { status: 'refunded' | 'already_refunded'; refundId: string; amountCents: number }
  | { status: 'unknown'; note: string };

const storeUrl = process.env.STORE_URL;
export const arm = (process.env.BENCH_ARM ?? 'unguarded') as Arm;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function http<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`${storeUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new HttpError(res.status, `store ${method} ${path}: ${res.status}`);
  return (await res.json()) as T;
}

// The bench names each run's thread after the run, so the thread id travels with every payment and
// reply. The mock store logs it as the run, instead of guessing from whichever run the harness
// started last.
const runHeader = (threadId: string | undefined): Record<string, string> => (threadId ? { 'x-bench-run': threadId } : {});

async function pay(orderId: string, amountCents: number, call: Call, idempotencyKey: string | null) {
  const send = (extra: Record<string, string> = {}) =>
    http<RefundRecord>(
      'POST',
      '/refunds',
      { orderId, amountCents, toolCallId: call.toolCallId },
      { ...runHeader(call.threadId), ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}), ...extra },
    );
  // KP: the request is with the payment service, which needs 400 ms. The process dies after 100.
  await killPoint('KP', { orderId, toolCallId: call.toolCallId }, async () => {
    send({ 'x-bench-slow': '400' }).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 100));
  });
  const r = await send();
  logEvent('payment_ok', { orderId, toolCallId: call.toolCallId, refundId: r.refundId, ...(idempotencyKey ? { key: idempotencyKey } : {}) });
  // K2: the payment service said 200, the tool has not returned. The dangerous window.
  await killPoint('K2', { orderId, toolCallId: call.toolCallId, refundId: r.refundId });
  await killPoint('OLD', { orderId, toolCallId: call.toolCallId, refundId: r.refundId });
  return r;
}

const find = async (by: 'key' | 'order', value: string) =>
  (await http<{ refund: RefundRecord | null }>('GET', `/refunds?${by}=${encodeURIComponent(value)}`)).refund;

const paid = (r: RefundRecord) => ({ status: 'refunded' as const, refundId: r.refundId, amountCents: r.amountCents });
const returned = (r: RefundRecord, call: Call) => {
  logEvent('tool_return', { tool: 'issue_refund', toolCallId: call.toolCallId, refundId: r.refundId });
  return paid(r);
};
const unknown = (note: string) => ({ status: 'unknown' as const, note: `${note} Do not retry; a person must check.` });

export async function lookupOrder(orderId: string, call: Call) {
  logEvent('tool_start', { tool: 'lookup_order', toolCallId: call.toolCallId, orderId });
  const { order } = await http<{ order: Order | null }>('GET', `/orders/${orderId}`);
  return order ? { found: true as const, ...order } : { found: false as const, orderId };
}

export async function issueRefund(orderId: string, amountCents: number, call: Call): Promise<RefundResult> {
  const { toolCallId } = call;
  logEvent('tool_start', { tool: 'issue_refund', toolCallId, orderId, arm });
  // K1: the model asked for the refund and the tool started. Nothing has been written or paid.
  await killPoint('K1', { orderId, toolCallId });
  // K4: the API answers 503 for 150 ms while this step runs. Not a kill.
  await blipPoint({ orderId, toolCallId });

  if (arm === 'order') return refundOrder(orderId, amountCents, call);
  if (arm === 'guarded') return refundCall(orderId, amountCents, call);
  return returned(await pay(orderId, amountCents, call, arm === 'key' ? `refund:${orderId}:${toolCallId}` : null), call);
}

/** The published guard: a ledger row written before the payment, keyed by order id and tool call id. It
 *  holds for a repeat of the same tool call, and only for that. */
async function refundCall(orderId: string, amountCents: number, call: Call): Promise<RefundResult> {
  const { toolCallId } = call;
  const key = `refund:${orderId}:${toolCallId}`;
  const row = await ledger.begin(orderId, toolCallId ?? 'none', key, amountCents);
  if (row.state === 'done') {
    logEvent('guard_reuse', { orderId, toolCallId, refundId: row.result.refundId });
    return row.result;
  }
  if (!row.fresh) {
    // Started earlier and never confirmed: ask the payment service by key.
    let found: RefundRecord | null;
    try {
      found = await find('key', key);
    } catch {
      logEvent('guard_unknown', { orderId, toolCallId });
      return unknown('Refund outcome unknown. Payment service unreachable.');
    }
    if (found) {
      const out = paid(found);
      await ledger.done(orderId, toolCallId ?? 'none', out);
      logEvent('guard_reconciled', { orderId, toolCallId, refundId: found.refundId });
      return out;
    }
    logEvent('guard_retry_same_key', { orderId, toolCallId });
  }
  const r = await pay(orderId, amountCents, call, key);
  await ledger.done(orderId, toolCallId ?? 'none', paid(r));
  return returned(r, call);
}

/** One refund per order, whoever asks and however often. The tool call id can change (the model is asked
 *  again after a lost answer, the customer writes twice), the order can't. This store only refunds an
 *  order in full; with partial refunds the key would name the return as well. */
async function refundOrder(orderId: string, amountCents: number, call: Call): Promise<RefundResult> {
  const { toolCallId } = call;
  const row = await orderLedger.begin(orderId, toolCallId, amountCents);
  const settle = async (r: { refundId: string; amountCents: number }, how: string) => {
    logEvent(how, { orderId, toolCallId, refundId: r.refundId });
    if (row.state !== 'done') await orderLedger.done(orderId, { refundId: r.refundId, amountCents: r.amountCents });
    return { status: row.toolCallId === toolCallId ? ('refunded' as const) : ('already_refunded' as const), refundId: r.refundId, amountCents: r.amountCents };
  };
  const handOver = (note: string) => {
    logEvent('guard_unknown', { orderId, toolCallId, note });
    return unknown(note);
  };
  if (row.amountCents !== amountCents) return handOver(`A refund of ${row.amountCents} cents was already started for this order, not ${amountCents}.`);
  if (row.state === 'done') return settle(row.result, 'guard_reuse');
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      // Ask by order first. It finds the refund when this database lost its row and when the key has expired.
      const found = await find('order', orderId);
      if (found && found.amountCents !== amountCents) return handOver(`This order was already refunded ${found.amountCents} cents, not ${amountCents}.`);
      if (found) return settle(found, 'guard_reconciled');
      const r = await pay(orderId, amountCents, call, `refund:${orderId}`);
      await orderLedger.done(orderId, { refundId: r.refundId, amountCents: r.amountCents });
      return returned(r, call);
    } catch (e) {
      // 409: another attempt's request is still running under this key. Wait for it, then ask again.
      if (!(e instanceof HttpError) || e.status !== 409) return handOver(`The payment service did not confirm (${(e as Error).message}).`);
      logEvent('guard_wait', { orderId, toolCallId });
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  return handOver('An earlier refund request for this order is still running.');
}

export async function sendReply(orderId: string, message: string, call: Call) {
  logEvent('tool_start', { tool: 'reply', toolCallId: call.toolCallId, orderId });
  await http('POST', '/replies', { orderId, message, toolCallId: call.toolCallId }, runHeader(call.threadId));
  // KR: the customer has the reply, the tool has not returned.
  await killPoint('KR', { orderId, toolCallId: call.toolCallId });
  return { sent: true };
}
