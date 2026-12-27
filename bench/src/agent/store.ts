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

/** The six orders above, or a made-up one per id from A-2000 up, for runs that need an order of their own. */
export function orderById(orderId: string): Order | null {
  const known = ORDERS.find((o) => o.orderId === orderId);
  if (known) return known;
  const n = Number(/^A-([2-9]\d{3})$/.exec(orderId)?.[1]);
  return n ? { ...ORDERS[n % ORDERS.length], orderId } : null;
}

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

/** The two answers a key can get besides the first refund. The status codes are Stripe's. */
export class KeyError extends Error {
  constructor(
    readonly status: 400 | 409,
    message: string,
  ) {
    super(message);
  }
}

// Stripe API v1 removes keys once they are at least 24 hours old, then treats the request as new:
// https://docs.stripe.com/api/idempotent_requests
export const KEY_TTL_MS = 24 * 3600_000;

export function createStore(now: () => number = Date.now) {
  const refunds: RefundRecord[] = [];
  const replies: { t: number; orderId: string; message: string; toolCallId: string | null; runTag?: string }[] = [];
  const byKey = new Map<string, RefundRecord>();
  const inFlight = new Set<string>();
  type Request = { orderId: string; amountCents: number; toolCallId: string | null; idempotencyKey: string | null; runTag?: string };

  const live = (key: string) => {
    const rec = byKey.get(key);
    return rec && now() - rec.t < KEY_TTL_MS ? rec : null;
  };

  /** Pays every request, unless it carries an idempotency key it still remembers: then it returns the
   *  first refund, or refuses if the order or amount changed. Like Stripe, except that a real card
   *  processor would also refuse to refund more than the original charge. */
  function refund(input: Request) {
    const first = input.idempotencyKey && live(input.idempotencyKey);
    if (first) {
      if (first.orderId !== input.orderId || first.amountCents !== input.amountCents)
        throw new KeyError(400, 'this idempotency key was first used with different parameters');
      refunds.push({ ...first, t: now(), toolCallId: input.toolCallId, outcome: 'replayed', runTag: input.runTag });
      return first;
    }
    const rec: RefundRecord = {
      t: now(),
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
  }

  return {
    refunds,
    replies,
    getOrder: orderById,
    refund,
    /** The same, but the money moves `ms` after the request arrives. Meanwhile its key answers 409.
     *  Returns the answer and the record to log for this request (a replay has its own record). */
    async refundSlowly(input: Request, ms: number) {
      const key = input.idempotencyKey;
      if (key && inFlight.has(key)) throw new KeyError(409, 'a request with this idempotency key is still running');
      if (key) inFlight.add(key);
      try {
        if (ms > 0) await new Promise((r) => setTimeout(r, ms));
        const answer = refund(input);
        return { answer, record: refunds.at(-1)! };
      } finally {
        if (key) inFlight.delete(key);
      }
    },
    findByKey: live,
    findByOrder: (orderId: string) => refunds.find((r) => r.orderId === orderId && r.outcome === 'paid') ?? null,
    reply(input: { orderId: string; message: string; toolCallId: string | null; runTag?: string }) {
      replies.push({ t: now(), ...input });
    },
  };
}
