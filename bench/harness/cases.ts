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
const DATABASE_URL = `postgres://mastra:bench-only-local@127.0.0.1:${a.pg}/mastra`;
const STORE_URL = `http://127.0.0.1:${a.port}`;
const dir = mkdtempSync(join(tmpdir(), 'refund-once-cases-'));
const env = { ...process.env, DATABASE_URL, STORE_URL, BENCH_CTRL_DIR: dir, STORE_PORT: a.port };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const post = (path: string, body: unknown) => fetch(STORE_URL + path, { method: 'POST', body: JSON.stringify(body) });
const payments = () =>
  readFileSync(join(dir, 'payments.jsonl'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));

type Answer = { status: string; amountCents?: number; note?: string };
class Worker {
  private child: ChildProcess;
  private waiting = new Map<number, (a: Answer) => void>();
  private n = 0;
  private constructor(arm: Arm, clockOffsetMs: number) {
    const callerEnv = { ...env, BENCH_ARM: arm, CLOCK_OFFSET_MS: String(clockOffsetMs) };
    this.child = a.python
      ? spawn(a.python, ['others/python/caller.py'], { env: callerEnv, stdio: ['pipe', 'pipe', 'inherit'] })
      : fork('harness/caller.ts', { execArgv: ['--import', 'tsx'], env: callerEnv });
    if (a.python) createInterface(this.child.stdout!).on('line', (l) => this.child.emit('message', JSON.parse(l)));
  }
  private send(message: object) {
    if (a.python) this.child.stdin!.write(JSON.stringify(message) + '\n');
    else this.child.send(message);
  }
  static async start(arm: Arm, clockOffsetMs = 0) {
    const w = new Worker(arm, clockOffsetMs);
    await new Promise((r) => w.child.once('message', r));
    w.child.on('message', (m: any) => w.waiting.get(m.n)?.(m.answer));
    return w;
  }
  refund(orderId: string, amountCents: number, toolCallId: string) {
    const n = this.n++;
    this.send({ n, orderId, amountCents, toolCallId });
    return new Promise<Answer>((r) => this.waiting.set(n, r));
  }
  async kill() {
    const gone = new Promise((r) => this.child.once('exit', r));
    this.child.kill('SIGKILL');
    await gone;
  }
}

// Each case makes every order's refund go wrong the same way, all orders at once, and returns the
// last answer each order got.
type Orders = { id: string; cents: number }[];
/** The worker dies while its payment requests are with the service, which pays them anyway. */
async function dieWaiting(arm: Arm, orders: Orders) {
  const w = await Worker.start(arm);
  await post('/_bench/slow', { ms: 1000 });
  for (const o of orders) void w.refund(o.id, o.cents, `call_${o.id}`);
  await sleep(600);
  await w.kill();
  await post('/_bench/slow', { ms: 0 });
}
async function retry(arm: Arm, orders: Orders, clockOffsetMs = 0) {
  const w = await Worker.start(arm, clockOffsetMs);
  const answers = await Promise.all(orders.map((o) => w.refund(o.id, o.cents, `call_${o.id}`)));
  await w.kill();
  return answers;
}

const CASES: { id: string; what: string; run: (arm: Arm, orders: Orders) => Promise<Answer[]> }[] = [
  {
    id: 'two-workers',
    what: 'Two workers run the same tool call at the same moment',
    async run(arm, orders) {
      const [x, y] = await Promise.all([Worker.start(arm), Worker.start(arm)]);
      await post('/_bench/slow', { ms: 300 });
      const both = await Promise.all(orders.map((o) => Promise.all([x, y].map((w) => w.refund(o.id, o.cents, `call_${o.id}`)))));
      await post('/_bench/slow', { ms: 0 });
      await Promise.all([x.kill(), y.kill()]);
      return both.map((answers) => answers.find((r) => r.status !== 'refunded') ?? answers[0]);
    },
  },
  {
    id: 'slow-service',
    what: 'The payment service is slow: the worker dies waiting, and the retry comes before the first request is paid',
    async run(arm, orders) {
      await dieWaiting(arm, orders);
      return retry(arm, orders);
    },
  },
  {
    id: 'other-amount',
    what: 'The same tool call comes back with another amount',
    async run(arm, orders) {
      await retry(arm, orders);
      return retry(arm, orders.map((o) => ({ ...o, cents: o.cents - 1000 })));
    },
  },
  {
    id: 'expired-key',
    what: 'The worker dies after the payment and the retry comes 25 hours later, when the key has expired',
    async run(arm, orders) {
      await dieWaiting(arm, orders);
      await sleep(1000);
      await post('/_bench/clock', { offsetMs: 25 * HOUR });
      const answers = await retry(arm, orders);
      await post('/_bench/clock', { offsetMs: 0 });
      return answers;
    },
  },
  {
    id: 'clock-moves',
    what: "The worker dies after the payment; the next worker's clock is a day ahead and the service's an hour behind",
    async run(arm, orders) {
      await dieWaiting(arm, orders);
      await sleep(1000);
      await post('/_bench/clock', { offsetMs: -HOUR });
      const answers = await retry(arm, orders, 24 * HOUR);
      await post('/_bench/clock', { offsetMs: 0 });
      return answers;
    },
  },
];

const db = new pg.Pool({ connectionString: DATABASE_URL, max: 1 });
await db.query(LEDGER_DDL);
await db.query('truncate refund_ledger, refund_by_order');
await db.end();
const store = spawn(process.execPath, ['--import', 'tsx', 'payments/server.ts'], { env, stdio: 'ignore' });
while (!(await fetch(`${STORE_URL}/orders/A-1042`).then((r) => r.ok, () => false))) await sleep(100);

const n = Number(a.n);
const tally = (xs: string[]) => Object.fromEntries([...new Set(xs)].sort().map((x) => [x, xs.filter((y) => y === x).length]));
const cases = [];
let nextOrder = 2000;
for (const c of CASES) {
  const arms: Record<string, unknown> = {};
  for (const arm of ARMS) {
    const orders = Array.from({ length: n }, () => ({ id: `A-${nextOrder++}`, cents: 5500 }));
    const answers = await c.run(arm, orders);
    await sleep(1200); // a slow request still on its way lands in its own case
    const paid = orders.map((o) => payments().filter((p) => p.orderId === o.id && p.outcome === 'paid').length);
    arms[arm] = { orders: n, once: paid.filter((x) => x === 1).length, twice: paid.filter((x) => x > 1).length, never: paid.filter((x) => x === 0).length, answers: tally(answers.map((r) => r.status)), load: Number(loadavg()[0].toFixed(1)) };
    console.log(`${c.id.padEnd(13)} ${arm.padEnd(9)} ${JSON.stringify(arms[arm])}`);
  }
  cases.push({ id: c.id, what: c.what, arms });
}
store.kill();
rmSync(dir, { recursive: true, force: true });

mkdirSync(dirname(a.out!), { recursive: true });
writeFileSync(a.out!, JSON.stringify({ ranOn: new Date().toISOString().slice(0, 10), node: process.version, ...(a.python ? { python: spawnSync(a.python, ['-V'], { encoding: 'utf8' }).stdout.trim() } : {}), machine: `${process.env.GITHUB_ACTIONS ? 'GitHub Actions, ' : ''}${cpus()[0].model.trim()}, ${cpus().length} threads`, cases }, null, 2) + '\n');
if (a.check) {
  // The run size may differ, so compare what every order in a cell did.
  const ending = (file: string) =>
    JSON.parse(readFileSync(file, 'utf8')).cases.flatMap((c: any) =>
      Object.entries<any>(c.arms).map(([arm, r]) => `${c.id} ${arm}: ${['once', 'twice', 'never'].filter((k) => r[k] > 0).join(' or ')}`),
    );
  const [want, got] = [ending(a.check), ending(a.out!)];
  const off = want.filter((w: string, i: number) => w !== got[i]).map((w: string, i: number) => `published ${w}`);
  if (off.length) {
    console.error(`Different from ${a.check}:\n${off.join('\n')}`);
    process.exit(1);
  }
  console.log(`Every case ended as in ${a.check}.`);
}
