// The made-up store and its mock payment service. The bench runs this as its own HTTP
// process (payments/server.ts) that is never killed. The Vercel deploy, which has no
// second process, uses the same code in memory.
import { randomUUID } from 'node:crypto';

export type Order = {
  orderId: string;
  customer: string;
  item: string;
  amountCents: number;
  status: 'delivered';
};

// Made up. No real store, customer or payment.
export const ORDERS: Order[] = [
  { orderId: 'A-1042', customer: 'cus_mira', item: 'Ceramic pour-over set', amountCents: 6400, status: 'delivered' },
  { orderId: 'A-1043', customer: 'cus_tomas', item: 'Walnut cutting board', amountCents: 8900, status: 'delivered' },
  { orderId: 'A-1044', customer: 'cus_ada', item: 'Linen apron', amountCents: 3200, status: 'delivered' },
  { orderId: 'A-1045', customer: 'cus_jun', item: 'Cast iron skillet', amountCents: 5500, status: 'delivered' },
  { orderId: 'A-1046', customer: 'cus_lena', item: 'Stoneware mug, pair', amountCents: 2800, status: 'delivered' },
  { orderId: 'A-1047', customer: 'cus_omar', item: 'Chef knife, 8 inch', amountCents: 12900, status: 'delivered' },
];

export type RefundRecord = {
  t: number;
  refundId: string;
  orderId: string;
  amountCents: number;
  toolCallId: string | null;
  idempotencyKey: string | null;
  outcome: 'paid' | 'replayed';
  runTag?: string;
};

export function createStore() {
  const refunds: RefundRecord[] = [];
  const replies: { t: number; orderId: string; message: string; toolCallId: string | null; runTag?: string }[] = [];
  const byKey = new Map<string, RefundRecord>();

  return {
    refunds,
    replies,
    getOrder: (orderId: string) => ORDERS.find((o) => o.orderId === orderId) ?? null,
    /** Pays every request, unless an idempotency key it has seen before comes back (then it returns the first refund, like Stripe). */
    refund(input: { orderId: string; amountCents: number; toolCallId: string | null; idempotencyKey: string | null; runTag?: string }) {
      if (input.idempotencyKey && byKey.has(input.idempotencyKey)) {
        const first = byKey.get(input.idempotencyKey)!;
        refunds.push({ ...first, t: Date.now(), toolCallId: input.toolCallId, outcome: 'replayed', runTag: input.runTag });
        return first;
      }
      const rec: RefundRecord = {
        t: Date.now(),
        refundId: `re_${randomUUID().slice(0, 10)}`,
        orderId: input.orderId,
        amountCents: input.amountCents,
        toolCallId: input.toolCallId,
        idempotencyKey: input.idempotencyKey,
        outcome: 'paid',
        runTag: input.runTag,
      };
      refunds.push(rec);
      if (input.idempotencyKey) byKey.set(input.idempotencyKey, rec);
      return rec;
    },
    findByKey: (key: string) => byKey.get(key) ?? null,
    reply(input: { orderId: string; message: string; toolCallId: string | null; runTag?: string }) {
      replies.push({ t: Date.now(), ...input });
    },
  };
}
