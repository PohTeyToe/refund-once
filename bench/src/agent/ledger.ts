// The userland guard's ledger: one Postgres row per (order id, tool call id), written
// before the payment call and marked done with the result after it.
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
)`;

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
