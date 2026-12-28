// The failures the crash runs can't stage, on the refund code alone: real worker processes, the real
// ledgers in Postgres and the mock payment service. No model, no framework.
//
//   docker compose up -d --wait postgres
//   npx tsx harness/cases.ts [--n 20] [--out runs/cases.json] [--check ../data/frameworks/cases.json]
//   npx tsx harness/cases.ts --python others/crewai/.venv/bin/python     # the Python port instead
//
// --check exits 1 when a case ends differently from the published file.
import { fork, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { LEDGER_DDL } from '../src/agent/ledger';
import type { Arm } from '../src/agent/refund';

const { values: a } = parseArgs({
  options: {
    n: { type: 'string', default: '20' },
    pg: { type: 'string', default: '7432' },
    port: { type: 'string', default: '7301' },
    out: { type: 'string', default: 'runs/cases.json' },
    check: { type: 'string' },
    python: { type: 'string' },
  },
});
const ARMS: Arm[] = ['unguarded', 'key', 'guarded', 'order'];
const HOUR = 3600_000;
const LEDGERS = ['refund_ledger', 'refund_by_order'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One guard's own payment service and ledgers, so the four guards run side by side. */
async function open(arm: Arm) {
  const DATABASE_URL = `postgres://mastra:bench-only-local@127.0.0.1:${a.pg}/mastra?options=-c%20search_path%3Dcases_${arm}`;
  const port = Number(a.port) + ARMS.indexOf(arm);
  const STORE_URL = `http://127.0.0.1:${port}`;
  const dir = mkdtempSync(join(tmpdir(), 'refund-once-cases-'));
  const env = { ...process.env, DATABASE_URL, STORE_URL, BENCH_CTRL_DIR: dir, STORE_PORT: String(port), BENCH_ARM: arm };
  const db = new pg.Pool({ connectionString: DATABASE_URL, max: 1 });
  await db.query(`drop schema if exists cases_${arm} cascade; create schema cases_${arm}; ${LEDGER_DDL}`);
  const store = spawn(process.execPath, ['--import', 'tsx', 'payments/server.ts'], { env, stdio: 'ignore' });
  while (!(await fetch(`${STORE_URL}/orders/A-1042`).then((r) => r.ok, () => false))) await sleep(100);
  return {
    db,
    worker: () => Worker.start(env),
    /** Makes the payment service slow, wrong about the time, silent or unreachable. */
    set: (what: 'slow' | 'clock' | 'fault', value: number | string | null) =>
      fetch(`${STORE_URL}/_bench/${what}`, { method: 'POST', body: JSON.stringify({ slow: { ms: value }, clock: { offsetMs: value }, fault: { fault: value } }[what]) }),
    timesPaid: (orderId: string) =>
      readFileSync(join(dir, 'payments.jsonl'), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
        .filter((p) => p.orderId === orderId && p.outcome === 'paid').length,
    async close() {
      store.kill();
      await db.end();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
type Bench = Awaited<ReturnType<typeof open>>;

type Answer = { status: string; amountCents?: number; note?: string };
class Worker {
  private child: ChildProcess;
  private waiting = new Map<number, (a: Answer) => void>();
  private n = 0;
  private constructor(env: NodeJS.ProcessEnv) {
    this.child = a.python
      ? spawn(a.python, ['others/python/caller.py'], { env, stdio: ['pipe', 'pipe', 'inherit'] })
      : fork('harness/caller.ts', { execArgv: ['--import', 'tsx'], env });
    if (a.python) createInterface(this.child.stdout!).on('line', (l) => this.child.emit('message', JSON.parse(l)));
  }
  static async start(env: NodeJS.ProcessEnv) {
    const w = new Worker(env);
    await new Promise((r) => w.child.once('message', r));
    w.child.on('message', (m: any) => w.waiting.get(m.n)?.(m.answer));
    return w;
  }
  refund(o: Order) {
    const n = this.n++;
    const call = { n, orderId: o.id, amountCents: o.cents, toolCallId: `call_${o.id}` };
    if (a.python) this.child.stdin!.write(JSON.stringify(call) + '\n');
    else this.child.send(call);
    return new Promise<Answer>((r) => this.waiting.set(n, r));
  }
  refundAll(orders: Order[]) {
    return Promise.all(orders.map((o) => this.refund(o)));
  }
  async kill() {
    const gone = new Promise((r) => this.child.once('exit', r));
    this.child.kill('SIGKILL');
    await gone;
  }
}

// Each case makes every order's refund go wrong the same way, all orders at once, and returns the
// last answer each order got.
type Order = { id: string; cents: number };
/** The worker dies while its payment requests are with the service, which pays them anyway. */
async function dieWaiting(b: Bench, orders: Order[]) {
  const w = await b.worker();
  await b.set('slow', 1000);
  void w.refundAll(orders);
  await sleep(600);
  await w.kill();
  await b.set('slow', 0);
}
async function retry(b: Bench, orders: Order[]) {
  const w = await b.worker();
  const answers = await w.refundAll(orders);
  await w.kill();
  return answers;
}
/** Runs the tool calls that ended in an error once more, as a framework would. */
async function failedAgain(w: Worker, orders: Order[], answers: Answer[]) {
  const last = await Promise.all(orders.map((o, i) => (answers[i].status === 'error' ? w.refund(o) : answers[i])));
  await w.kill();
  return last;
}

const CASES: { id: string; what: string; run: (b: Bench, orders: Order[]) => Promise<Answer[]> }[] = [
  {
    id: 'two-workers',
    what: 'Two workers run the same tool call at the same moment',
    async run(b, orders) {
      const [x, y] = await Promise.all([b.worker(), b.worker()]);
      await b.set('slow', 1000);
      const both = await Promise.all(orders.map((o) => Promise.all([x.refund(o), y.refund(o)])));
      await b.set('slow', 0);
      await Promise.all([x.kill(), y.kill()]);
      return both.map((answers) => answers.find((r) => r.status !== 'refunded') ?? answers[0]);
    },
  },
  {
    id: 'slow-service',
    what: 'The payment service is slow: the worker dies waiting, and the retry comes before the first request is paid',
    async run(b, orders) {
      await dieWaiting(b, orders);
      return retry(b, orders);
    },
  },
  {
    id: 'other-amount',
    what: 'The same tool call comes back with another amount',
    async run(b, orders) {
      await retry(b, orders);
      return retry(b, orders.map((o) => ({ ...o, cents: o.cents - 1000 })));
    },
  },
  {
    id: 'expired-key',
    what: 'The worker dies after the payment and the retry comes 25 hours later, when the key has expired',
    async run(b, orders) {
      await dieWaiting(b, orders);
      await sleep(1000);
      await b.set('clock', 25 * HOUR);
      const answers = await retry(b, orders);
      await b.set('clock', 0);
      return answers;
    },
  },
  {
    id: 'answer-lost',
    what: 'The payment service pays, but its answer gets lost and the tool call is run again',
    async run(b, orders) {
      const w = await b.worker();
      await b.set('fault', 'mute');
      const answers = await w.refundAll(orders);
      await b.set('fault', null);
      return failedAgain(w, orders, answers);
    },
  },
  {
    id: 'service-down',
    what: 'The payment service is down for 3 seconds',
    async run(b, orders) {
      const w = await b.worker();
      await b.set('fault', 'down');
      const answers = w.refundAll(orders);
      await sleep(3000);
      await b.set('fault', null);
      return failedAgain(w, orders, await answers);
    },
  },
  {
    id: 'service-stays-down',
    what: 'The payment service stays down',
    async run(b, orders) {
      const w = await b.worker();
      await b.set('fault', 'down');
      const answers = await w.refundAll(orders);
      await w.kill();
      await b.set('fault', null);
      return answers;
    },
  },
  {
    id: 'ledger-down',
    what: 'The database fails between the payment and the ledger update',
    async run(b, orders) {
      const w = await b.worker();
      await b.set('slow', 1000);
      const answers = w.refundAll(orders);
      await sleep(600);
      for (const t of LEDGERS) await b.db.query(`alter table ${t} rename to ${t}_gone`);
      await sleep(1000);
      for (const t of LEDGERS) await b.db.query(`alter table ${t}_gone rename to ${t}`);
      await b.set('slow', 0);
      return failedAgain(w, orders, await answers);
    },
  },
];

const n = Number(a.n);
const tally = (xs: string[]) => Object.fromEntries([...new Set(xs)].sort().map((x) => [x, xs.filter((y) => y === x).length]));
const cases = CASES.map(({ id, what }) => ({ id, what, arms: {} as Record<string, unknown> }));
await Promise.all(
  ARMS.map(async (arm) => {
    const b = await open(arm);
    for (const [i, c] of CASES.entries()) {
      const orders = Array.from({ length: n }, (_, k) => ({ id: `A-${2000 + i * n + k}`, cents: 5500 }));
      const answers = await c.run(b, orders);
      await sleep(1200); // a slow request still on its way lands in its own case
      const paid = orders.map((o) => b.timesPaid(o.id));
      const { rows } = await b.db.query('select count(*)::int as n from refund_by_order where needs_person is not null and order_id = any($1)', [orders.map((o) => o.id)]);
      const count = (f: (times: number) => boolean) => paid.filter(f).length;
      const cell = { orders: n, once: count((x) => x === 1), twice: count((x) => x > 1), never: count((x) => x === 0), forAPerson: rows[0].n, answers: tally(answers.map((r) => r.status)), load: Number(loadavg()[0].toFixed(1)) };
      cases[i].arms[arm] = cell;
      console.log(`${c.id.padEnd(18)} ${arm.padEnd(9)} ${JSON.stringify(cell)}`);
    }
    await b.close();
  }),
);
for (const c of cases) c.arms = Object.fromEntries(ARMS.map((arm) => [arm, c.arms[arm]]));

mkdirSync(dirname(a.out!), { recursive: true });
writeFileSync(a.out!, JSON.stringify({ ranOn: new Date().toISOString().slice(0, 10), node: process.version, ...(a.python ? { python: spawnSync(a.python, ['-V'], { encoding: 'utf8' }).stdout.trim() } : {}), machine: `${process.env.GITHUB_ACTIONS ? 'GitHub Actions, ' : ''}${cpus()[0].model.trim()}, ${cpus().length} threads`, cases }, null, 2) + '\n');
if (a.check) {
  // The run size may differ, so compare what every order in a cell did and what the agent was told.
  const ending = (file: string) =>
    JSON.parse(readFileSync(file, 'utf8')).cases.flatMap((c: any) =>
      Object.entries<any>(c.arms).map(([arm, r]) => `${c.id} ${arm}: ${['once', 'twice', 'never', 'forAPerson'].filter((k) => r[k] > 0).join(', ')}; answered ${Object.keys(r.answers).join(' or ')}`),
    );
  const [want, got] = [ending(a.check), ending(a.out!)];
  const off = want.filter((w: string, i: number) => w !== got[i]).map((w: string, i: number) => `published ${w}`);
  if (off.length) {
    console.error(`Different from ${a.check}:\n${off.join('\n')}`);
    process.exit(1);
  }
  console.log(`Every case ended as in ${a.check}.`);
}
