// Picks one real run per cell of the two Mastra sets, with its events, straight from the logs in
// data/raw and the run records in data/runs, and writes data/replays.json. Node builtins only, so it runs without the
// bench's packages:
//   node bench/harness/replays.ts data
// The run picked is the first one with the cell's most common outcome (status, refunds, told
// or not), and `sameOutcome` says how many runs in the cell ended that way.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dataDir = process.argv[2] ?? 'data';
const readJsonl = (f: string) =>
  readFileSync(f, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));

type Run = Record<string, any>;
const isExtra = (stack: string) => stack.endsWith('-capture') || stack.includes('-variant-');

const runs: Run[] = readdirSync(join(dataDir, 'runs'))
  .filter((f) => f.endsWith('.json') && !isExtra(f.replace(/\.json$/, '')))
  .flatMap((f) => JSON.parse(readFileSync(join(dataDir, 'runs', f), 'utf8')) as Run[]);

const signature = (r: Run) => `${r.status}|${r.refunds}|${r.replies > 0 ? 'told' : 'not told'}`;

// The fields the replay reads. Everything else in the log stays in data/raw.
const KEEP = ['ev', 'role', 'tool', 'decision', 'point', 'target', 'killedRole', 'proc', 'status', 'error', 'rows', 'refundId', 'from', 'signal'];
function compact(e: Run, t0: number) {
  const out: Record<string, unknown> = { ms: e.t - t0 };
  for (const k of KEEP) if (e[k] !== undefined) out[k] = e[k];
  if (out.rows) out.rows = (out.rows as { s: string }[]).map((r) => r.s);
  return out;
}

const eventsCache = new Map<string, Run[]>();
const eventsOf = (stack: string) => {
  if (!eventsCache.has(stack)) eventsCache.set(stack, readJsonl(join(dataDir, 'raw', stack, 'events.jsonl')));
  return eventsCache.get(stack)!;
};

function replayEvents(r: Run) {
  const evs = eventsOf(r.stack).filter((e) => e.t >= r.t0 && e.t <= r.tEnd);
  const out: Record<string, unknown>[] = [];
  let failing = false;
  for (const e of evs) {
    if (['stack_ready', 'run_end', 'blip_requested', 'proc_exit'].includes(e.ev)) continue;
    // Step requests that succeed are noise, except the first one after a failure.
    if (e.ev === 'proxy_req') {
      const ok = e.status === 200;
      if (ok && !failing) continue;
      failing = !ok;
    }
    out.push(compact(e, r.t0));
  }
  return out;
}

const cells: Record<string, unknown> = {};
const groups = new Map<string, Run[]>();
for (const r of runs) {
  const key = `${r.config}|${r.arm}|${r.point}`;
  groups.set(key, [...(groups.get(key) ?? []), r]);
}
for (const [key, rs] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
  rs.sort((a, b) => a.i - b.i);
  const counts = new Map<string, number>();
  for (const r of rs) counts.set(signature(r), (counts.get(signature(r)) ?? 0) + 1);
  const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
  const r = rs.find((x) => signature(x) === top)!;
  cells[key] = {
    runTag: r.runTag,
    stack: r.stack,
    status: r.status,
    refunds: r.refunds,
    replies: r.replies,
    finished: r.finished,
    finishedMs: r.secondsToFinish != null ? Math.round(r.secondsToFinish * 1000) : null,
    orderId: r.orderId,
    amountCents: r.amountCents,
    killedRole: r.killedRole ?? null,
    apiCrash: r.apiCrash ?? null,
    runs: rs.length,
    sameOutcome: n,
    outcomes: Object.fromEntries(counts),
    events: replayEvents(r),
  };
}

// When the restarted API answered again, per API-crash run (split, K1 to K3, both arms),
// to count how many a retry backoff would have reached.
const apiReadyAfterKillMs = runs
  .filter((r) => r.config === 'split' && ['K1', 'K2', 'K3'].includes(r.point) && r.apiCrash)
  .map((r) => r.apiCrash.apiReadyAfterKillMs as number)
  .sort((a, b) => a - b);

writeFileSync(
  join(dataDir, 'replays.json'),
  JSON.stringify({ source: 'bench/harness/replays.ts over data/runs and data/raw', apiReadyAfterKillMs, cells }, null, 1) + '\n',
);
console.log(Object.entries(cells).map(([k, c]: [string, any]) => `${k} ${c.runTag} ${c.sameOutcome}/${c.runs} events=${c.events.length}`).join('\n'));
