// The guards' ledgers in Postgres. A row is written before the payment call and marked done with the
// result after it. `ledger` has one per (order id, tool call id), `orderLedger` one per order.
import pg from 'pg';

let pool: pg.Pool | null = null;
const db = () => (pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 }));

export const LEDGER_DDL = `
create table if not exists refund_ledger (
  order_id text not null,
  tool_call_id text not null,
  idem_key text not null,
  amount_cents integer not null,
  state text not null check (state in ('started', 'done')),
  result jsonb,
  started_at timestamptz not null default now(),
  done_at timestamptz,
  primary key (order_id, tool_call_id)
);
create table if not exists refund_by_order (
  order_id text primary key,
  tool_call_id text,
  amount_cents integer not null,
  state text not null check (state in ('started', 'done')),
  result jsonb
);
alter table refund_by_order add column if not exists needs_person text`;

export const ledger = {
  /** Inserts a `started` row, or returns the existing one. `fresh` is true when this call created it. */
  async begin(orderId: string, toolCallId: string, key: string, amountCents: number) {
    const ins = await db().query(
      `insert into refund_ledger (order_id, tool_call_id, idem_key, amount_cents, state)
       values ($1, $2, $3, $4, 'started') on conflict do nothing returning state`,
      [orderId, toolCallId, key, amountCents],
    );
    if (ins.rowCount === 1) return { fresh: true, state: 'started' as const, result: null };
    const cur = await db().query(`select state, result from refund_ledger where order_id = $1 and tool_call_id = $2`, [
      orderId,
      toolCallId,
    ]);
    return { fresh: false, state: cur.rows[0].state as 'started' | 'done', result: cur.rows[0].result };
  },
  async done(orderId: string, toolCallId: string, result: unknown) {
    await db().query(
      `update refund_ledger set state = 'done', result = $3, done_at = now() where order_id = $1 and tool_call_id = $2`,
      [orderId, toolCallId, JSON.stringify(result)],
    );
  },
};

/** One row per order. The first call to ask for an order's refund creates it; every later call reads it.
 *  The refunds a person has to look at are the rows where `needs_person` says why. */
export const orderLedger = {
  async begin(orderId: string, toolCallId: string | null, amountCents: number) {
    await db().query(
      `insert into refund_by_order (order_id, tool_call_id, amount_cents, state)
       values ($1, $2, $3, 'started') on conflict do nothing`,
      [orderId, toolCallId, amountCents],
    );
    const { rows } = await db().query(`select tool_call_id, amount_cents, state, result from refund_by_order where order_id = $1`, [orderId]);
    const r = rows[0];
    return { toolCallId: r.tool_call_id as string | null, amountCents: r.amount_cents as number, state: r.state as 'started' | 'done', result: r.result };
  },
  async done(orderId: string, result: unknown) {
    await db().query(`update refund_by_order set state = 'done', result = $2, needs_person = null where order_id = $1`, [orderId, JSON.stringify(result)]);
  },
  async needsPerson(orderId: string, why: string) {
    await db().query(`update refund_by_order set needs_person = $2 where order_id = $1`, [orderId, why]);
  },
};
