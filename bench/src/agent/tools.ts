import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { blipPoint, killPoint, logEvent } from './hooks';
import { createStore, type RefundRecord } from './store';
import { ledger } from './ledger';

// With STORE_URL set (the bench) the tools call the mock store over HTTP, so its log
// survives every kill. Without it (the Vercel deploy) they use the same mock in memory.
const storeUrl = process.env.STORE_URL;
const local = storeUrl ? null : createStore();
const guarded = process.env.BENCH_ARM === 'guarded';

async function http<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`${storeUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`store ${method} ${path}: ${res.status}`);
  return (await res.json()) as T;
}

// The bench names each run's memory thread after the run, so the thread id travels with
// every payment and reply. The mock store logs it as the run, instead of guessing from
// whichever run the harness started last.
const runHeader = (threadId: string | undefined): Record<string, string> => (threadId ? { 'x-bench-run': threadId } : {});

async function pay(orderId: string, amountCents: number, toolCallId: string | null, idempotencyKey: string | null, threadId?: string) {
  if (local) return local.refund({ orderId, amountCents, toolCallId, idempotencyKey });
  return http<RefundRecord>(
    'POST',
    '/refunds',
    { orderId, amountCents, toolCallId },
    {
      ...runHeader(threadId),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    },
  );
}

async function findRefundByKey(key: string): Promise<RefundRecord | null> {
  if (local) return local.findByKey(key);
  const r = await http<{ refund: RefundRecord | null }>('GET', `/refunds?key=${encodeURIComponent(key)}`);
  return r.refund;
}

export const lookupOrder = createTool({
  id: 'lookup_order',
  description: 'Look up an order by id. Read only.',
  inputSchema: z.object({ orderId: z.string() }),
  execute: async ({ orderId }, ctx) => {
    logEvent('tool_start', { tool: 'lookup_order', toolCallId: ctx?.agent?.toolCallId, orderId });
    const order = local ? local.getOrder(orderId) : (await http<{ order: any }>('GET', `/orders/${orderId}`)).order;
    if (!order) return { found: false, orderId };
    return { found: true, ...order };
  },
});

const refundOut = (r: RefundRecord) => ({ status: 'refunded' as const, refundId: r.refundId, amountCents: r.amountCents });

export const issueRefund = createTool({
  id: 'issue_refund',
  description: 'Refund an order in full through the payment service.',
  inputSchema: z.object({ orderId: z.string(), amountCents: z.number().int(), reason: z.string() }),
  execute: async ({ orderId, amountCents }, ctx) => {
    const toolCallId = ctx?.agent?.toolCallId ?? null;
    const threadId = ctx?.agent?.threadId;
    logEvent('tool_start', { tool: 'issue_refund', toolCallId, orderId, arm: guarded ? 'guarded' : 'unguarded' });
    // The deployed copy (in-memory store, no hooks) refuses a second refund of an order it has
    // already paid, for as long as the function instance keeps its memory. Check and pay happen in
    // one synchronous step, so two concurrent requests can't both pay. The bench's store runs over
    // HTTP (STORE_URL), so the bench never takes this path and its numbers are unchanged.
    if (local) {
      const earlier = local.refunds.find((r) => r.orderId === orderId && r.outcome === 'paid');
      if (earlier) return { status: 'already_refunded' as const, refundId: earlier.refundId, amountCents: earlier.amountCents };
      return refundOut(local.refund({ orderId, amountCents, toolCallId, idempotencyKey: null }));
    }
    // K1: the model asked for the refund and the tool started. Nothing has been written or paid.
    await killPoint('K1', { orderId, toolCallId });
    // K4: the API answers 503 for 150 ms while this step runs. Not a kill.
    await blipPoint({ orderId, toolCallId });

    if (!guarded) {
      const r = await pay(orderId, amountCents, toolCallId, null, threadId);
      logEvent('payment_ok', { orderId, toolCallId, refundId: r.refundId });
      // K2: the payment service said 200, the tool has not returned. The dangerous window.
      await killPoint('K2', { orderId, toolCallId, refundId: r.refundId });
      logEvent('tool_return', { tool: 'issue_refund', toolCallId, refundId: r.refundId });
      return refundOut(r);
    }

    // Guarded arm: a ledger row in Postgres, written before the payment call, keyed by
    // order id and tool call id. The payment service honours the same key, like Stripe.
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
        found = await findRefundByKey(key);
      } catch {
        logEvent('guard_unknown', { orderId, toolCallId });
        return {
          status: 'unknown' as const,
          note: 'Refund outcome unknown. Payment service unreachable. Do not retry; a person must check.',
        };
      }
      if (found) {
        const out = refundOut(found);
        await ledger.done(orderId, toolCallId ?? 'none', out);
        logEvent('guard_reconciled', { orderId, toolCallId, refundId: found.refundId });
        return out;
      }
      logEvent('guard_retry_same_key', { orderId, toolCallId });
    }
    const r = await pay(orderId, amountCents, toolCallId, key, threadId);
    logEvent('payment_ok', { orderId, toolCallId, refundId: r.refundId, key });
    await killPoint('K2', { orderId, toolCallId, refundId: r.refundId });
    const out = refundOut(r);
    await ledger.done(orderId, toolCallId ?? 'none', out);
    logEvent('tool_return', { tool: 'issue_refund', toolCallId, refundId: r.refundId });
    return out;
  },
});

export const reply = createTool({
  id: 'reply',
  description: 'Send the reply to the customer.',
  inputSchema: z.object({ orderId: z.string(), message: z.string() }),
  execute: async ({ orderId, message }, ctx) => {
    const toolCallId = ctx?.agent?.toolCallId ?? null;
    logEvent('tool_start', { tool: 'reply', toolCallId, orderId });
    if (local) local.reply({ orderId, message, toolCallId });
    else await http('POST', '/replies', { orderId, message, toolCallId }, runHeader(ctx?.agent?.threadId));
    return { sent: true };
  },
});

export const mockLog = () => local;
