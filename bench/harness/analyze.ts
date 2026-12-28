// Turns the raw bench logs (runs/<stack>/*.jsonl) into the files the page reads.
// Every number on the page comes from here or from the raw logs it copies.
//   tsx harness/analyze.ts [runs folder] [output folder]
// The output goes to runs/analysis unless another folder is named. A folder that already holds
// a bigger set, or another release's, is left alone (harness/publish.ts).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { attribute, type Ev, type Rec, type RunWindow } from './attribution';
import { whyNotReplace } from './publish';

const [runsDir = 'runs', outDir = 'runs/analysis'] = process.argv.slice(2);
const readJsonl = (f: string) =>
  existsSync(f)
    ? readFileSync(f, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : [];

const stacks = (existsSync(runsDir) ? readdirSync(runsDir, { withFileTypes: true }) : [])
  .filter((d) => d.isDirectory() && existsSync(join(runsDir, d.name, 'runs.jsonl')))
  .map((d) => d.name);
if (!stacks.length) {
  console.error(`No finished runs in ${runsDir}/. Run harness/run.ts first and check its output.`);
  process.exit(1);
}

type Run = Record<string, any>;
type Logged = Run & Rec;
const all: Run[] = [];
// Strict attribution (harness/attribution.ts) over every stack's raw logs. Any run whose
// counts change under it stops the script: the page's numbers would be wrong.
const check = { runs: 0, payments: 0, replies: 0, orphans: 0, mislabelled: 0, countChanges: [] as string[] };
const eventsByStack = new Map<string, Run[]>();
const paysByStack = new Map<string, Run[]>();
const repliesByStack = new Map<string, Run[]>();

for (const s of stacks) {
  const runs = readJsonl(join(runsDir, s, 'runs.jsonl'));
  const events = readJsonl(join(runsDir, s, 'events.jsonl'));
  eventsByStack.set(s, events);
  paysByStack.set(s, readJsonl(join(runsDir, s, 'payments.jsonl')));
  repliesByStack.set(s, readJsonl(join(runsDir, s, 'replies.jsonl')));
  const pays = paysByStack.get(s)!;
  const reps = repliesByStack.get(s)!;
  const pa = attribute(pays as Logged[], runs as RunWindow[], events as Ev[]);
  const ra = attribute(reps as Logged[], runs as RunWindow[], events as Ev[]);
  check.runs += runs.length;
  check.payments += pays.length;
  check.replies += reps.length;
  check.orphans += pa.orphans.length + ra.orphans.length;
  check.mislabelled += pa.mislabelled.length + ra.mislabelled.length;
  for (const r of runs) {
    const mine = pa.byRun.get(r.runTag)!;
    const strict = {
      refunds: mine.filter((p) => p.outcome === 'paid').length,
      replayedByKey: mine.filter((p) => p.outcome === 'replayed').length,
      replies: ra.byRun.get(r.runTag)!.length,
    };
    if (strict.refunds !== r.refunds || strict.replayedByKey !== r.replayedByKey || strict.replies !== r.replies)
      check.countChanges.push(`${r.runTag}: ${JSON.stringify(strict)}`);
  }
  for (const r of runs) {
    const ev = events.filter((e) => e.t >= r.t0 && e.t <= r.tEnd);
    r.stack = s;
    r.guardEvents = {
      reuse: ev.filter((e) => e.ev === 'guard_reuse').length,
      reconciled: ev.filter((e) => e.ev === 'guard_reconciled').length,
      unknown: ev.filter((e) => e.ev === 'guard_unknown').length,
      retrySameKey: ev.filter((e) => e.ev === 'guard_retry_same_key').length,
    };
    const fails = ev.filter((e) => e.ev === 'proxy_req' && e.status !== 200);
    r.failedStepRequests = fails.length;
    r.failedStepRequestSpanMs = fails.length > 1 ? fails[fails.length - 1].t - fails[0].t : 0;
    r.apiCrash = apiCrash(r, ev);
    all.push(r);
  }
}

if (check.countChanges.length) throw new Error(`strict attribution changes counts:\n${check.countChanges.join('\n')}`);

// Split runs where the API process was killed: when did the workers give up on the step,
// when did the restarted API answer again, and what did storage hold for the run then?
// Only the reruns log proc_ready and snapshot_state; older runs get nulls here.
function apiCrash(r: Run, ev: Run[]) {
  const kill = ev.find((e) => e.ev === 'kill' && e.role === 'api');
  if (!kill) return null;
  const fails = ev.filter((e) => e.ev === 'proxy_req' && e.status !== 200 && e.t >= kill.t);
  const ready = ev.find((e) => e.ev === 'proc_ready' && e.proc === 'api' && e.t >= kill.t);
  const snaps = ev.filter((e) => e.ev === 'snapshot_state');
  const at = (t: number) => [...snaps].reverse().find((e) => e.t <= t)?.rows ?? null;
  const fmt = (rows: Run[] | null) => (rows == null ? null : rows.length ? rows.map((x) => x.s).join(',') : 'none');
  return {
    failedRequests: fails.length,
    lastFailAfterKillMs: fails.length ? fails[fails.length - 1].t - kill.t : null,
    apiReadyAfterKillMs: ready ? ready.t - kill.t : null,
    rowsGoneAfterKillMs: (() => {
      const gone = snaps.find((e) => e.t > kill.t && e.rows.length === 0);
      return gone ? gone.t - kill.t : null;
    })(),
    snapshotAtKill: fmt(at(kill.t)),
    snapshotAtApiReady: ready ? fmt(at(ready.t)) : null,
    snapshotAtEnd: snaps.length ? fmt(snaps[snaps.length - 1].rows) : null,
  };
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Number((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2).toFixed(1));
};
const round1 = (x: number | null) => (x == null ? null : Number(x.toFixed(1)));

// Capture stacks (dir name contains "-capture") re-run a few guarded K2 runs to save the
// ledger rows for the timeline. They are kept out of the scoreboard counts.
const isCapture = (s: string) => s.includes('-capture');
// Variant stacks (dir name contains "-variant-") change one setting and are reported
// on their own, never mixed into the scoreboard.
const isVariant = (s: string) => s.includes('-variant-');
const isExtra = (s: string) => isCapture(s) || isVariant(s);
const key = (r: Run) => `${r.config}|${r.arm}|${r.point}`;
const cells = new Map<string, Run[]>();
for (const r of all.filter((x) => !isExtra(x.stack))) {
  if (!cells.has(key(r))) cells.set(key(r), []);
  cells.get(key(r))!.push(r);
}

const POINT_ORDER = ['K0', 'KM', 'K1', 'KP', 'K2', 'K2W', 'K3', 'KR', 'K4', 'OLD', 'DUP'];
function summarize(runs: Run[]) {
  runs.sort((a, b) => a.i - b.i);
  const r0 = runs[0];
  const rec = runs.map((r) => r.secondsToRecover).filter((x): x is number => x != null);
  const statuses: Record<string, number> = {};
  for (const r of runs) statuses[r.status] = (statuses[r.status] ?? 0) + 1;
  return {
    config: r0.config,
    arm: r0.arm,
    point: r0.point,
    runs: runs.length,
    killFired: runs.filter((r) => r.killFired).length,
    killedRoles: [...new Set(runs.map((r) => r.killedRole).filter(Boolean))],
    finished: runs.filter((r) => r.finished).length,
    right: runs.filter((r) => r.right).length,
    statuses,
    refunds: runs.map((r) => r.refunds),
    replies: runs.map((r) => r.replies),
    finishedRuns: runs.map((r) => r.finished),
    paidTwice: runs.filter((r) => r.refunds >= 2).length,
    refundedNotTold: runs.filter((r) => !r.finished && r.refunds >= 1 && r.replies === 0).length,
    refundedOnce: runs.filter((r) => r.finished && r.refunds === 1).length,
    toldTwice: runs.filter((r) => r.status === 'told_twice').length,
    neverRefunded: runs.filter((r) => r.refunds === 0).length,
    forAPerson: runs.filter((r) => r.forAPerson).length,
    recoveryMedianSec: median(rec),
    recoveryMaxSec: rec.length ? round1(Math.max(...rec)) : null,
    sameToolCallIdOnReplay: runs.filter((r) => r.refundToolStarts > 1 && r.distinctRefundToolCallIds === 1).length,
    refundToolRanTwice: runs.filter((r) => r.refundToolStarts > 1).length,
    askedAgainWithNewId: runs.filter((r) => r.refundCallIdsAsked > 1).length,
    guard: {
      reuse: runs.filter((r) => r.guardEvents.reuse > 0).length,
      reconciled: runs.filter((r) => r.guardEvents.reconciled > 0).length,
      unknown: runs.filter((r) => r.guardEvents.unknown > 0).length,
      replayedByKey: runs.filter((r) => r.replayedByKey > 0).length,
    },
    blip: {
      allThree503: runs.filter((r) => r.proxied503 >= 3).length,
      allThree503Dropped: runs.filter((r) => r.proxied503 >= 3 && !r.finished).length,
      fewer503: runs.filter((r) => r.proxied503 > 0 && r.proxied503 < 3).length,
      fewer503Finished: runs.filter((r) => r.proxied503 > 0 && r.proxied503 < 3 && r.finished).length,
    },
    // How busy the machine was, for judging cells whose outcome depends on timing.
    loadMax: runs.some((r) => r.load != null) ? Math.max(...runs.map((r) => r.load ?? 0)) : null,
    failedStepRequestsMedian: median(runs.map((r) => r.failedStepRequests)),
    failedStepRequestSpanMsMax: Math.max(...runs.map((r) => r.failedStepRequestSpanMs)),
    apiCrash: crashSummary(runs),
    runTags: runs.map((r) => r.runTag),
  };
}

function crashSummary(runs: Run[]) {
  const c = runs.map((r) => r.apiCrash).filter((x) => x && x.apiReadyAfterKillMs != null);
  if (!c.length) return null;
  const count = (k: string) => {
    const out: Record<string, number> = {};
    for (const x of c) out[x[k] ?? 'n/a'] = (out[x[k] ?? 'n/a'] ?? 0) + 1;
    return out;
  };
  return {
    runs: c.length,
    lastFailAfterKillMsMax: Math.max(...c.map((x) => x.lastFailAfterKillMs ?? 0)),
    apiReadyAfterKillMsMin: Math.min(...c.map((x) => x.apiReadyAfterKillMs)),
    apiReadyAfterKillMsMedian: median(c.map((x) => x.apiReadyAfterKillMs)),
    apiReadyAfterKillMsMax: Math.max(...c.map((x) => x.apiReadyAfterKillMs)),
    rowsGoneAfterKillMsMax: Math.max(...c.map((x) => x.rowsGoneAfterKillMs ?? Infinity)),
    rowsGoneBeforeApiReady: c.filter((x) => x.rowsGoneAfterKillMs != null && x.rowsGoneAfterKillMs < x.apiReadyAfterKillMs).length,
    gaveUpBeforeApiReady: c.filter((x) => x.lastFailAfterKillMs != null && x.lastFailAfterKillMs < x.apiReadyAfterKillMs).length,
    snapshotAtKill: count('snapshotAtKill'),
    snapshotAtApiReady: count('snapshotAtApiReady'),
    snapshotAtEnd: count('snapshotAtEnd'),
  };
}

const cellOut = [...cells.values()]
  .map(summarize)
  .sort(
    (a, b) => a.config.localeCompare(b.config) || POINT_ORDER.indexOf(a.point) - POINT_ORDER.indexOf(b.point) || b.arm.localeCompare(a.arm),
  );

// The release under test, from the versions each stack logged when it came up.
const ready = [...eventsByStack.values()].map((ev) => ev.find((e) => e.ev === 'stack_ready')).filter((e) => e?.packages);
const packagesOf = ready.map((e) => e!.packages);
const cores = [...new Set(packagesOf.map((p) => p['@mastra/core'] as string).filter(Boolean))];
if (cores.length > 1) throw new Error(`these runs mix @mastra/core releases: ${cores.join(', ')}`);

// Mastra and the AI SDK both use the `ai` package, at different versions.
const packages: Record<string, string> = {};
for (const e of ready)
  for (const [name, version] of Object.entries(e!.packages as Record<string, string>))
    packages[(packages[name] ?? version) === version ? name : `${name} (${e!.config})`] = version;

// How long a run got to finish, and how long the harness then waited for a late duplicate. Logged with every
// stack since 2026-12-27. Before that run-all.sh and run-frameworks.sh set them, to these values.
const hasSplit = cellOut.some((c) => c.config === 'split');
const limits: Record<string, { deadlineSec: number; settleSec: number }> = {};
for (const e of ready)
  limits[e!.config] = {
    deadlineSec: e!.deadlineSec ?? (e!.config === 'ai-sdk' ? 120 : 45),
    settleSec: e!.settleSec ?? (e!.config === 'split' ? 10 : 5),
  };

const meta = {
  core: cores[0] ?? null,
  packages,
  generatedAt: new Date().toISOString(),
  ranOn: 'Docker (Postgres 16, Redis 7) and Node on Linux, stacks side by side',
  machines: [...new Set(ready.map((e) => e!.machine).filter(Boolean))],
  firstRunAt: new Date(Math.min(...all.map((r) => r.t0))).toISOString(),
  lastRunAt: new Date(Math.max(...all.map((r) => r.tEnd))).toISOString(),
  totalRuns: all.filter((r) => !isExtra(r.stack)).length,
  captureRuns: all.filter((r) => isCapture(r.stack)).length,
  variantRuns: all.filter((r) => isVariant(r.stack)).length,
  attributionCheck: { ...check, countChanges: check.countChanges.length },
  // The page reads the first form. A set with other frameworks has one entry per framework instead.
  ...(hasSplit || !ready.length ? { deadlineSec: 45, settleSec: { single: 5, split: 10 } } : { limits }),
};

const variants = stacks.filter(isVariant).map((s) => ({ stack: s, ...summarize(all.filter((r) => r.stack === s)) }));
const refusal = whyNotReplace(outDir, { meta, cells: cellOut, variants });
if (refusal) {
  console.error(`Nothing written: ${refusal}.\nName another output folder, or none to use runs/analysis.`);
  process.exit(1);
}
mkdirSync(join(outDir, 'raw'), { recursive: true });
mkdirSync(join(outDir, 'runs'), { recursive: true });
writeFileSync(join(outDir, 'results.json'), JSON.stringify({ meta, cells: cellOut, variants }, null, 2) + '\n');
for (const s of stacks) {
  // Raw evidence, copied as is (process logs included). The only edit: this folder's path,
  // and any other path in the bench box's home directory, becomes /srv. Old fired-*.json kill markers are left out
  // (events.jsonl logs every kill).
  cpSync(join(runsDir, s), join(outDir, 'raw', s), { recursive: true, filter: (f) => !/fired-[^/\\]*\.json$/.test(f) });
  for (const f of readdirSync(join(outDir, 'raw', s)).filter((f) => f.endsWith('.log'))) {
    const p = join(outDir, 'raw', s, f);
    writeFileSync(p, readFileSync(p, 'utf8').replaceAll(resolve('..'), '/srv/refund-once').replace(/\/home\/[^/\s]+\/(work\/)?/g, '/srv/'));
  }
  const runs = all.filter((r) => r.stack === s).map(({ client, ...r }) => ({ ...r, clientStreamError: client?.error ?? null }));
  writeFileSync(join(outDir, 'runs', `${s}.json`), JSON.stringify(runs, null, 2) + '\n');
}

// The first screen and the K2 timelines are about the split setup. A set without it stops here.
// Headline. First the result the docs don't predict: in the split setup an API crash
// mid-step fails the run (K1, K2, K3, both arms). Then the cost of the documented
// at-least-once replay at K2, without and with the documented idempotency key.
const cell = (config: string, arm: string, point: string) =>
  cellOut.find((c) => c.config === config && c.arm === arm && c.point === point);
const sum = (cs: any[], k: string) => cs.reduce((n, c) => n + c[k], 0);
// A partial set has only some of these cells; the counts then cover the ones it has.
const some = <T,>(xs: (T | undefined)[]) => xs.filter((x): x is T => x != null);
const most = (f: 'min' | 'max', xs: number[]) => (xs.length ? Math[f](...xs) : null);
const apiCells = some(['unguarded', 'guarded'].flatMap((arm) => ['K1', 'K2', 'K3'].map((p) => cell('split', arm, p))));
const crash = apiCells.map((c) => c.apiCrash).filter(Boolean);
const replayCells = { unguarded: some([cell('single', 'unguarded', 'K2'), cell('split', 'unguarded', 'K2W')]), guarded: some([cell('single', 'guarded', 'K2'), cell('split', 'guarded', 'K2W')]) };
if (hasSplit) writeFileSync(
  join(outDir, 'headline.json'),
  JSON.stringify(
    {
      apiCrash: {
        runs: sum(apiCells, 'runs'),
        finished: sum(apiCells, 'finished'),
        refundedNotTold: sum(apiCells, 'refundedNotTold'),
        lastFailAfterKillMsMax: most('max', crash.map((c: any) => c.lastFailAfterKillMsMax)),
        apiReadyAfterKillMsMin: most('min', crash.map((c: any) => c.apiReadyAfterKillMsMin)),
        apiReadyAfterKillMsMax: most('max', crash.map((c: any) => c.apiReadyAfterKillMsMax)),
        gaveUpBeforeApiReady: sum(crash, 'gaveUpBeforeApiReady'),
        rowsGoneAfterKillMsMax: most('max', crash.map((c: any) => c.rowsGoneAfterKillMsMax)),
        rowsGoneBeforeApiReady: sum(crash, 'rowsGoneBeforeApiReady'),
        withSnapshotPolling: sum(crash, 'runs'),
      },
      replay: {
        window: 'K2: the payment service answered 200, the tool has not returned',
        unguarded: { runs: sum(replayCells.unguarded, 'runs'), paidTwice: sum(replayCells.unguarded, 'paidTwice') },
        guarded: { runs: sum(replayCells.guarded, 'runs'), right: sum(replayCells.guarded, 'right') },
      },
    },
    null,
    2,
  ) + '\n',
);

// Timelines: one real run per case, straight from the logs.
function timeline(stack: string, runTag: string) {
  const r = all.find((x) => x.runTag === runTag)!;
  const events = eventsByStack
    .get(stack)!
    .filter((e) => e.t >= r.t0 && e.t <= r.tEnd)
    .map((e) => ({ ...e, ms: e.t - r.t0 }));
  return {
    runTag,
    stack,
    status: r.status,
    refunds: r.refunds,
    replies: r.replies,
    finishedMs: r.secondsToFinish != null ? Math.round(r.secondsToFinish * 1000) : null,
    t0: r.t0,
    events,
    payments: paysByStack
      .get(stack)!
      .filter((p) => p.runTag === runTag)
      .map((p) => ({ ...p, ms: p.t - r.t0 })),
    replyLog: repliesByStack
      .get(stack)!
      .filter((p) => p.runTag === runTag)
      .map((p) => ({ ...p, ms: p.t - r.t0 })),
    ledgerRows: (r.ledgerRows ?? []).map((l: any) => ({
      ...l,
      startedMs: l.started_ms ? Number(l.started_ms) - r.t0 : null,
      doneMs: l.done_ms ? Number(l.done_ms) - r.t0 : null,
    })),
  };
}
const firstTag = (config: string, arm: string, point: string) => cell(config, arm, point)?.runTags[0];
const stackOf = (tag: string) => all.find((r) => r.runTag === tag)!.stack;
const captureStacks = stacks.filter(isCapture);
const tl: Record<string, unknown> = {};
for (const [name, config, point] of [
  ['splitWorker', 'split', 'K2W'],
  ['single', 'single', 'K2'],
  ['splitApi', 'split', 'K2'],
] as const) {
  const u = firstTag(config, 'unguarded', point);
  // Guarded timelines show the ledger rows. Runs that didn't save them (first round) use the
  // capture run for the same case instead.
  const main = firstTag(config, 'guarded', point);
  if (!u || !main) continue; // a partial set without this pair
  const hasLedger = (all.find((r) => r.runTag === main)?.ledgerRows ?? []).length > 0;
  const cap = all.find((r) => captureStacks.includes(r.stack) && r.config === config && r.point === point && r.arm === 'guarded');
  const g = hasLedger || !cap ? main : cap.runTag;
  tl[name] = { unguarded: timeline(stackOf(u), u), guarded: timeline(stackOf(g), g) };
}
if (hasSplit) writeFileSync(join(outDir, 'timelines.json'), JSON.stringify(tl, null, 2) + '\n');
console.log(`stacks=${stacks.length} runs=${all.length} cells=${cellOut.length} attribution=${JSON.stringify(meta.attributionCheck)}`);
for (const v of variants) console.log(`variant ${v.stack} ${JSON.stringify(v.statuses)} crash=${JSON.stringify(v.apiCrash)}`);
for (const c of cellOut)
  console.log(
    `${c.config.padEnd(6)} ${c.arm.padEnd(9)} ${c.point.padEnd(3)} n=${c.runs} right=${c.right} twice=${c.paidTwice} notTold=${c.refundedNotTold} ${JSON.stringify(c.statuses)} rec=${c.recoveryMedianSec}/${c.recoveryMaxSec} sameId=${c.sameToolCallIdOnReplay} guard=${JSON.stringify(c.guard)} failSpan=${c.failedStepRequestSpanMsMax}`,
  );
