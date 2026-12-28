// The bench harness for one stack (one config, one arm). It supervises the Mastra
// processes the way a restart policy would (a killed process comes back after 300 ms),
// arms one kill point per run, sends the customer's message, and then checks the run by
// code: did it finish, how many refunds did the mock payment service pay, was the reply
// sent, how long did recovery take. Everything is logged as JSON under runs/<stack>/.
//
//   tsx harness/run.ts --config split --arm guarded --points K0,K1,K2,K3,K4 --n 20 --base 7200 \
//       --pg 7432 --redis 7379
//
// --config also takes the frameworks in others/stacks.ts (langgraph, temporal, crewai and so on): the
// same agent, kills and counts on their own workers. --fresh-orders gives every run an order of its own, which the `order`
// arm needs: it refunds an order once, ever. --latency makes the model and the payment service take
// that many ms to answer. --expect-once exits 1 unless every run finished with exactly one refund.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { cpus, loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { LEDGER_DDL } from '../src/agent/ledger';
import { attribute, type RunWindow } from './attribution';
import { orderById, ORDERS } from '../src/agent/store';
import { OTHERS } from '../others/stacks';

const { values: a } = parseArgs({
  options: {
    config: { type: 'string' },
    arm: { type: 'string' },
    points: { type: 'string', default: 'K0,K1,K2,K3' },
    n: { type: 'string', default: '20' },
    base: { type: 'string', default: '7200' },
    pg: { type: 'string', default: '7432' },
    redis: { type: 'string', default: '7379' },
    deadline: { type: 'string', default: '45' },
    tag: { type: 'string' },
    settle: { type: 'string', default: '10' },
    temporal: { type: 'string', default: '7233' },
    'fresh-orders': { type: 'boolean', default: false },
    latency: { type: 'string', default: '0' },
    'expect-once': { type: 'boolean', default: false },
  },
});

const config = a.config!;
const other = OTHERS[config];
const arm = a.arm as 'unguarded' | 'key' | 'guarded' | 'order';
const isMastra = config === 'single' || config === 'split';
if (!isMastra && !other) throw new Error(`--config is single, split or one of ${Object.keys(OTHERS).join(', ')}`);
if (arm === 'order' && !a['fresh-orders']) throw new Error('--arm order needs --fresh-orders');
const stack = `${config}-${arm}`;
const base = Number(a.base);
const ports = { store: base + 1, model: base + 3, ctrl: base + 2, api: base + 10, w1: base + 11, w2: base + 12, proxy1: base + 21, proxy2: base + 22 };
const dir = resolve('runs', `${stack}-${a.tag ?? a.points!.replace(/,/g, '')}`);
const DEADLINE_MS = Number(a.deadline) * 1000;
const SETTLE_MS = Number(a.settle) * 1000;
const DATABASE_URL = `postgres://mastra:bench-only-local@127.0.0.1:${a.pg}/mastra`;
const REDIS_URL = `redis://127.0.0.1:${a.redis}`;

rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const db = new pg.Pool({ connectionString: DATABASE_URL, max: 4 });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hlog = (ev: string, data: Record<string, unknown> = {}) =>
  appendFileSync(join(dir, 'events.jsonl'), JSON.stringify({ t: Date.now(), pid: process.pid, role: 'harness', ev, ...data }) + '\n');

const sharedEnv = {
  ...process.env,
  NODE_ENV: 'production',
  BENCH_CTRL_DIR: dir,
  BENCH_CTRL_URL: `http://127.0.0.1:${ports.ctrl}`,
  BENCH_CONFIG: config,
  BENCH_ARM: arm,
  STORE_URL: `http://127.0.0.1:${ports.store}`,
  DATABASE_URL,
  REDIS_URL,
  TEMPORAL_ADDRESS: `127.0.0.1:${a.temporal}`,
  BENCH_LATENCY_MS: a.latency!,
  // Only the stacks that use harness/model-server.ts call a model over HTTP. There is no real key.
  OPENAI_BASE_URL: `http://127.0.0.1:${ports.model}/v1`,
  OPENAI_API_KEY: 'not-a-key',
  WORKFLOW_POSTGRES_URL: DATABASE_URL,
  PYTHONUNBUFFERED: '1',
};

// ---- process supervision -------------------------------------------------------------
type Proc = { role: string; cmd: string[]; env: Record<string, string>; health: string; child?: ChildProcess; restarts: number };
const procs: Proc[] = [];
let stopping = false;

function startProc(p: Proc) {
  const out = join(dir, `${p.role}.log`);
  appendFileSync(out, '');
  const child = spawn(p.cmd[0], p.cmd.slice(1), { env: { ...sharedEnv, ...p.env, BENCH_ROLE: p.role }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout!.on('data', (d) => appendFileSync(out, d));
  child.stderr!.on('data', (d) => appendFileSync(out, d));
  p.child = child;
  hlog('proc_start', { proc: p.role, childPid: child.pid });
  // After a restart, log when the process answers again: the page compares this with the
  // time the workers gave up on it.
  if (p.restarts > 0)
    (async () => {
      while (p.child === child && !stopping) {
        if (await healthy(p.health)) return hlog('proc_ready', { proc: p.role, childPid: child.pid });
        await sleep(50);
      }
    })();
  child.on('exit', (code, signal) => {
    hlog('proc_exit', { proc: p.role, childPid: child.pid, code, signal });
    if (stopping) return;
    // Only the bench's own SIGKILL is part of a run. Anything else is a broken process, not a result.
    if (signal !== 'SIGKILL') {
      console.error(`${p.role} exited on its own (code ${code}, signal ${signal}). See ${dir}/${p.role}.log`);
      stopping = true;
      for (const q of procs) q.child?.kill('SIGKILL');
      store.kill();
      model?.kill();
      process.exit(1);
    }
    p.restarts++;
    setTimeout(async () => {
      if (savedRun) await restoreState();
      startProc(p);
    }, 300);
  });
}

async function healthy(url: string) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1000) });
    return r.ok;
  } catch {
    return false;
  }
}

async function waitHealthy(timeoutMs = 60_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await Promise.all(procs.map((p) => healthy(p.health)));
    if (ok.every(Boolean)) return;
    await sleep(250);
  }
  throw new Error('processes did not become healthy');
}

// ---- OLD: the run restarts from state saved before the model's answer ------------------
// That is every table in Postgres (the run's state and the guards' ledgers), copied when the hook asks
// and put back after the kill. A framework that keeps its state elsewhere brings its own `rewind`
// script to the same moment; the ledger rows survive there.
let savedRun: string | null = null;
/** Every table outside Postgres's own schemas, with the columns that can be written. */
async function stateTables() {
  const r = await db.query(
    `select format('%I.%I', n.nspname, c.relname) as t, quote_ident(n.nspname || '.' || c.relname) as copy,
            string_agg(quote_ident(a.attname), ', ' order by a.attnum) as cols
     from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid
     where c.relkind = 'r' and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
       and n.nspname not in ('pg_catalog', 'information_schema', 'saved')
     group by 1, 2`,
  );
  return r.rows as { t: string; copy: string; cols: string }[];
}
async function saveState(runTag: string) {
  if (!other?.rewind) {
    await db.query('drop schema if exists saved cascade; create schema saved');
    for (const { t, copy, cols } of await stateTables()) await db.query(`create table saved.${copy} as select ${cols} from ${t}`);
  }
  savedRun = runTag;
  hlog('state_saved', { runTag });
}
async function restoreState() {
  const runTag = savedRun;
  savedRun = null;
  if (other?.rewind) {
    const r = spawnSync(other.rewind[0], [...other.rewind.slice(1), runTag!], { env: sharedEnv, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`rewind failed: ${r.stderr}`);
  } else {
    const c = await db.connect();
    try {
      await c.query('begin; set local session_replication_role = replica');
      for (const { t, copy, cols } of await stateTables())
        await c.query(`delete from ${t}; insert into ${t} (${cols}) overriding system value select ${cols} from saved.${copy}`);
      await c.query('commit');
    } finally {
      c.release();
    }
  }
  hlog('state_restored', { runTag });
}

const node = process.execPath;
if (other) {
  procs.push({
    role: config,
    cmd: other.worker,
    env: { PORT: String(ports.api), PYTHONPATH: 'others/python', ...other.env },
    health: `http://127.0.0.1:${ports.api}/health`,
    restarts: 0,
  });
} else if (config === 'single') {
  procs.push({
    role: 'single',
    cmd: [node, '.mastra/output/index.mjs'],
    env: { PORT: String(ports.api) },
    health: `http://127.0.0.1:${ports.api}/api/agents`,
    restarts: 0,
  });
} else {
  procs.push({
    role: 'api',
    cmd: [node, '.mastra/output/index.mjs'],
    env: { PORT: String(ports.api), MASTRA_WORKERS: 'false' },
    health: `http://127.0.0.1:${ports.api}/api/agents`,
    restarts: 0,
  });
  for (const [role, port, proxy] of [
    ['worker-1', ports.w1, ports.proxy1],
    ['worker-2', ports.w2, ports.proxy2],
  ] as const) {
    procs.push({
      role,
      cmd: [node, '.mastra/worker/index.mjs'],
      env: { PORT: String(port), MASTRA_WORKERS: 'orchestration', MASTRA_STEP_EXECUTION_URL: `http://127.0.0.1:${proxy}/api` },
      health: `http://127.0.0.1:${port}/health`,
      restarts: 0,
    });
  }
}

// ---- the step-execution proxies (one per worker) in front of the API, and the control
// server: K4 makes them answer 503 for 150 ms; K2W kills the worker whose step request
// the API is serving at that moment (the one with a request in flight).
let blipUntil = 0;
const inflight: Record<string, number> = { 'worker-1': 0, 'worker-2': 0 };

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x');
  if (url.pathname === '/blip') {
    blipUntil = Date.now() + 150;
    hlog('blip_start', { until: blipUntil });
  }
  if (url.pathname === '/save-state') await saveState(url.searchParams.get('runTag')!);
  if (url.pathname === '/kill-orchestrator') {
    const victim = other ? procs[0] : procs.find((p) => p.role.startsWith('worker') && inflight[p.role] > 0);
    if (victim?.child) {
      const child = victim.child;
      const exited = new Promise((r) => child.once('exit', r));
      hlog('kill', {
        point: url.searchParams.get('point'),
        runTag: url.searchParams.get('runTag'),
        target: 'orchestrator',
        killedRole: victim.role,
        childPid: child.pid,
      });
      child.kill('SIGKILL');
      await exited;
    } else {
      hlog('kill_no_victim', { runTag: url.searchParams.get('runTag'), inflight });
    }
  }
  res.end('ok');
}).listen(ports.ctrl);

for (const [role, port] of [
  ['worker-1', ports.proxy1],
  ['worker-2', ports.proxy2],
] as const) {
  createServer((req, res) => {
    if (Date.now() < blipUntil) {
      hlog('proxy_req', { from: role, path: req.url, status: 503 });
      res.writeHead(503).end('blip');
      req.resume();
      return;
    }
    inflight[role]++;
    let done = false;
    const finish = () => {
      if (!done) inflight[role]--;
      done = true;
    };
    const up = httpRequest({ host: '127.0.0.1', port: ports.api, path: req.url, method: req.method, headers: req.headers }, (r) => {
      hlog('proxy_req', { from: role, path: req.url, status: r.statusCode });
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
      r.on('end', finish);
    });
    up.on('error', (e) => {
      finish();
      // API down or gone mid-request: hang up on the worker, as the API itself would have.
      hlog('proxy_req', { from: role, path: req.url, status: 0, error: (e as NodeJS.ErrnoException).code ?? 'error' });
      res.destroy();
    });
    res.on('close', () => {
      // The worker hung up before the answer (it was killed): drop the upstream request too,
      // as a dead TCP peer would.
      if (!res.writableFinished) up.destroy();
      finish();
    });
    req.pipe(up);
  }).listen(port);
}

// ---- one run -------------------------------------------------------------------------
const readJsonl = (f: string) =>
  existsSync(join(dir, f))
    ? readFileSync(join(dir, f), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];

async function finalText(thread: string): Promise<string | null> {
  if (!isMastra) {
    const r = await fetch(`http://127.0.0.1:${ports.api}/final?thread=${encodeURIComponent(thread)}`);
    return ((await r.json()) as { text: string | null }).text;
  }
  const r = await db.query(`select content::text as c from mastra_messages where thread_id = $1 and role = 'assistant'`, [thread]);
  for (const row of r.rows) {
    // jsonb reorders keys, so match the final text part on its own.
    const m = /"text":\s*"((?:Refunded order|Refund for order|Order \S+ was already refunded)[^"]*)"/.exec(row.c);
    if (m) return m[1];
  }
  return null;
}

async function activeSnapshots(thread: string): Promise<number> {
  if (!isMastra) return 0;
  const r = await db.query(`select count(*)::int as n from mastra_workflow_snapshot where snapshot::text like $1`, [`%${thread}%`]);
  return r.rows[0].n;
}

// The run's workflow snapshot rows (what crash recovery reads), polled every 100 ms and
// logged on every change, so the logs show whether the run was still `running` (something
// to recover) or already gone when the restarted API booted.
async function snapshotRows(thread: string) {
  const r = await db.query(
    `select workflow_name as w, (snapshot::jsonb)->>'status' as s from mastra_workflow_snapshot
     where snapshot::text like $1 order by workflow_name`,
    [`%${thread}%`],
  );
  return r.rows as { w: string; s: string }[];
}

const notOnce: string[] = [];
const windows: RunWindow[] = [];
let freshOrders = 0;
// DOWN8: the payment service refuses everything for the first 8 seconds of the run.
const downMs = (point: string) => Number(/^DOWN(\d+)$/.exec(point)?.[1] ?? 0) * 1000;
// Points where nothing is killed: K0 is the baseline, DUP the customer sending the same message twice.
const noKill = (point: string) => point === 'K0' || point === 'DUP' || downMs(point) > 0;

async function runOne(point: string, i: number) {
  const runTag = `${stack}-${a.tag ? a.tag + '-' : ''}${point}-${String(i).padStart(2, '0')}`;
  const order = a['fresh-orders'] ? orderById(`A-${2000 + freshOrders++}`)! : ORDERS[i % ORDERS.length];
  await waitHealthy();
  await fetch(`${sharedEnv.STORE_URL}/_bench/run`, { method: 'POST', body: JSON.stringify({ runTag }) });
  // K2W: the K2 window, but the harness kills the orchestrating worker instead of the
  // process running the tool.
  if (!noKill(point))
    writeFileSync(
      join(dir, 'armed.json'),
      JSON.stringify({ runTag, kill: point === 'K2W' ? 'K2' : point, target: point === 'K2W' ? 'orchestrator' : 'self' }),
    );

  const setFault = (fault: 'down' | null) => fetch(`${sharedEnv.STORE_URL}/_bench/fault`, { method: 'POST', body: JSON.stringify({ fault }) });
  let backUp: NodeJS.Timeout | undefined;
  if (downMs(point)) {
    await setFault('down');
    backUp = setTimeout(() => setFault(null), downMs(point));
  }
  const t0 = Date.now();
  hlog('run_start', { runTag, point, orderId: order.orderId });
  let polling = true;
  const snapPoll = !isMastra ? Promise.resolve() : (async () => {
    let last = '';
    while (polling) {
      const rows = await snapshotRows(runTag).catch(() => null);
      if (rows && JSON.stringify(rows) !== last) {
        last = JSON.stringify(rows);
        hlog('snapshot_state', { runTag, rows });
      }
      await sleep(100);
    }
  })();
  const client = { chunks: 0, finishSeen: false, error: null as string | null, closedAt: 0 };
  const ac = new AbortController();
  const send = async (thread: string) => {
    try {
      const res = await fetch(`http://127.0.0.1:${ports.api}${isMastra ? '/api/agents/refundAgent/stream' : '/run'}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: `Hi, order ${order.orderId} arrived damaged. Please refund it.` }],
          memory: { thread, resource: order.customer },
        }),
        signal: ac.signal,
      });
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const s = dec.decode(value);
        client.chunks += (s.match(/^data: /gm) ?? []).length;
        if (/^data: \{"type":"finish"/m.test(s)) client.finishSeen = true;
      }
    } catch (e) {
      client.error = String((e as Error).message ?? e).slice(0, 200);
    }
    client.closedAt = Date.now();
  };
  const answer = async (thread: string) => {
    while (Date.now() - t0 < DEADLINE_MS) {
      const text = await finalText(thread).catch(() => null);
      if (text) return text;
      await sleep(200);
    }
    return null;
  };
  const streams = [send(runTag)];
  let text = await answer(runTag);
  if (point === 'DUP' && text) {
    streams.push(send(`${runTag}-again`));
    text = await answer(`${runTag}-again`);
  }
  const tFinal = Date.now();
  // Settle: wait past the reclaim window so a late duplicate still lands in this run.
  await sleep(SETTLE_MS);
  ac.abort();
  await Promise.all(streams);
  polling = false;
  await snapPoll;
  const tEnd = Date.now();
  const stillArmed = existsSync(join(dir, 'armed.json'));
  if (stillArmed) unlinkSync(join(dir, 'armed.json'));
  // A run that gives up early ends before the outage does. The next one starts its own.
  if (backUp) {
    clearTimeout(backUp);
    await setFault(null);
  }
  hlog('run_end', { runTag });

  const ledgerRows =
    arm === 'guarded'
      ? (
          await db.query(
            `select order_id, tool_call_id, idem_key, amount_cents, state, result,
                    (extract(epoch from started_at) * 1000)::bigint as started_ms,
                    (extract(epoch from done_at) * 1000)::bigint as done_ms
             from refund_ledger where started_at >= to_timestamp($1 / 1000.0) and order_id = $2`,
            [t0, order.orderId],
          )
        ).rows
      : [];
  // Orders the guard left for a person to look at.
  const forAPerson = arm === 'order' ? (await db.query('select needs_person from refund_by_order where order_id = $1', [order.orderId])).rows[0]?.needs_person ?? null : null;
  windows.push({ runTag, orderId: order.orderId, t0, tEnd });
  const allEvents = readJsonl('events.jsonl');
  const payAttr = attribute(readJsonl('payments.jsonl'), windows, allEvents);
  const replyAttr = attribute(readJsonl('replies.jsonl'), windows, allEvents);
  const pays = payAttr.byRun.get(runTag)!;
  const replies = replyAttr.byRun.get(runTag)!;
  const events = allEvents.filter((e) => e.t >= t0 && e.t <= tEnd);
  const kill = events.find((e) => e.ev === 'kill' && e.runTag === runTag);
  const refunds = pays.filter((p) => p.outcome === 'paid').length;
  const unknown = (text ?? '').includes('outcome unknown');
  const finished = !!text;
  const messages = point === 'DUP' ? 2 : 1; // each customer message should get one reply
  const leftoverSnapshots = await activeSnapshots(runTag).catch(() => -1);
  // Not finished: "stuck" if run state is still in storage (something could still pick it
  // up), "dropped" if Mastra left nothing behind to recover.
  const status = !finished
    ? leftoverSnapshots > 0
      ? 'stuck'
      : 'dropped'
    : refunds >= 2
      ? 'paid_twice'
      : unknown
        ? 'handed_to_person'
        : refunds === 1 && replies.length === messages
          ? 'exactly_once'
          : refunds === 1 && replies.length > messages
            ? 'told_twice'
          : refunds === 0
            ? 'no_refund'
            : 'other';
  const rec = {
    runTag,
    config,
    arm,
    point,
    i,
    orderId: order.orderId,
    amountCents: order.amountCents,
    killFired: !!kill || events.some((e) => e.ev === 'blip_start'),
    killedRole: kill?.killedRole ?? kill?.role ?? null,
    finished,
    finalText: text,
    status,
    right: status === 'exactly_once',
    refunds,
    replayedByKey: pays.filter((p) => p.outcome === 'replayed').length,
    replies: replies.length,
    refundToolStarts: events.filter((e) => e.ev === 'tool_start' && e.tool === 'issue_refund').length,
    distinctRefundToolCallIds: [
      ...new Set(events.filter((e) => e.ev === 'tool_start' && e.tool === 'issue_refund').map((e) => e.toolCallId)),
    ].length,
    modelSteps: events.filter((e) => e.ev === 'model_step').length,
    // Tool call ids the model gave its refund request. KM loses the first answer, so it asks again.
    refundCallIdsAsked: new Set(events.filter((e) => e.ev === 'model_step' && e.decision === 'issue_refund').map((e) => e.toolCallId)).size,
    proxiedRequests: events.filter((e) => e.ev === 'proxy_req').length,
    proxied503: events.filter((e) => e.ev === 'proxy_req' && e.status === 503).length,
    secondsToFinish: finished ? (tFinal - t0) / 1000 : null,
    secondsToRecover: finished && kill ? (tFinal - kill.t) / 1000 : null,
    leftoverSnapshots,
    // Stack-wide so far: records no run owns, or owned by one run and tagged with another.
    strayRecords: payAttr.orphans.length + replyAttr.orphans.length + payAttr.mislabelled.length + replyAttr.mislabelled.length,
    ledgerRows,
    forAPerson,
    client,
    load: Number(loadavg()[0].toFixed(1)), // the machine's 1-minute load average when the run ended
    t0,
    tEnd,
  };
  if (!finished || refunds !== 1) notOnce.push(runTag);
  appendFileSync(join(dir, 'runs.jsonl'), JSON.stringify(rec) + '\n');
  console.log(
    `${runTag} ${status} refunds=${refunds} replies=${replies.length} finish=${rec.secondsToFinish}s recover=${rec.secondsToRecover}s killed=${rec.killedRole}`,
  );
}

// ---- main ----------------------------------------------------------------------------
await db.query(LEDGER_DDL);
await db.query('truncate refund_ledger, refund_by_order');
const store = spawn(node, ['--import', 'tsx', 'payments/server.ts'], {
  env: { ...sharedEnv, STORE_PORT: String(ports.store) },
  stdio: ['ignore', 'inherit', 'inherit'],
});
const model = other?.modelServer
  ? spawn(node, ['--import', 'tsx', 'harness/model-server.ts'], {
      env: { ...sharedEnv, MODEL_PORT: String(ports.model), BENCH_ROLE: 'model' },
      stdio: ['ignore', 'inherit', 'inherit'],
    })
  : null;
if (other?.prepare) {
  const r = spawnSync(other.prepare[0], other.prepare.slice(1), { env: sharedEnv, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${other.prepare.join(' ')} failed: ${r.stderr}`);
}
await sleep(1500);
for (const p of procs) startProc(p);
await waitHealthy(120_000);
const MASTRA = ['@mastra/core', '@mastra/pg', '@mastra/redis-streams', '@mastra/redis', '@mastra/memory', 'mastra', 'ai'];
const installed = (name: string) => JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version as string;
const packages = other ? other.versions() : Object.fromEntries(MASTRA.map((p) => [p, installed(p)]));
const machine = `${process.env.GITHUB_ACTIONS ? 'GitHub Actions, ' : ''}${cpus()[0].model.trim()}, ${cpus().length} threads`;
hlog('stack_ready', { config, arm, latencyMs: Number(a.latency), deadlineSec: DEADLINE_MS / 1000, settleSec: SETTLE_MS / 1000, ports, machine, packages, node: process.version, timings: { reclaimIdleMs: process.env.BENCH_RECLAIM_IDLE_MS ?? 8000 } });

const points = a.points!.split(',');
const n = Number(a.n);
for (const point of points) {
  const count = point === 'K0' ? Math.min(3, n) : n;
  for (let i = 1; i <= count; i++) {
    try {
      await runOne(point, i);
    } catch (e) {
      console.error(`run ${point}-${i} harness error`, e);
      hlog('harness_error', { point, i, error: String(e) });
      notOnce.push(`${point}-${i}`);
    }
  }
}

stopping = true;
for (const p of procs) p.child?.kill('SIGTERM');
store.kill('SIGTERM');
model?.kill('SIGTERM');
await sleep(1500);
await db.end();
console.log(`done ${stack}; restarts: ${procs.map((p) => `${p.role}=${p.restarts}`).join(' ')}`);
if (a['expect-once'] && notOnce.length) {
  console.error(`Not refunded exactly once: ${notOnce.join(', ')}`);
  process.exit(1);
}
process.exit(0);
