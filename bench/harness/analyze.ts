// Turns the raw bench logs (runs/<stack>/*.jsonl) into the files the page reads.
// Every number on the page comes from here or from the raw logs it copies.
//   tsx harness/analyze.ts runs ../data
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [runsDir = 'runs', outDir = '../data'] = process.argv.slice(2);
const readJsonl = (f: string) =>
  existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

const stacks = readdirSync(runsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(runsDir, d.name, 'runs.jsonl')))
  .map((d) => d.name);

type Run = Record<string, any>;
const all: Run[] = [];
const eventsByStack = new Map<string, Run[]>();
const paysByStack = new Map<string, Run[]>();
const repliesByStack = new Map<string, Run[]>();

mkdirSync(join(outDir, 'raw'), { recursive: true });
mkdirSync(join(outDir, 'runs'), { recursive: true });
for (const s of stacks) {
  const runs = readJsonl(join(runsDir, s, 'runs.jsonl'));
  const events = readJsonl(join(runsDir, s, 'events.jsonl'));
  eventsByStack.set(s, events);
  paysByStack.set(s, readJsonl(join(runsDir, s, 'payments.jsonl')));
  repliesByStack.set(s, readJsonl(join(runsDir, s, 'replies.jsonl')));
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
    all.push(r);
  }
  // Raw evidence, copied as is (process logs included). The only edit: the bench box's home
  // directory in stack traces becomes /srv.
  cpSync(join(runsDir, s), join(outDir, 'raw', s), { recursive: true });
  for (const f of readdirSync(join(outDir, 'raw', s)).filter((f) => f.endsWith('.log'))) {
    const p = join(outDir, 'raw', s, f);
    writeFileSync(p, readFileSync(p, 'utf8').replace(/\/home\/[^/\s]+\/work\//g, '/srv/'));
  }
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
const key = (r: Run) => `${r.config}|${r.arm}|${r.point}`;
const cells = new Map<string, Run[]>();
for (const r of all.filter((x) => !isCapture(x.stack))) {
  if (!cells.has(key(r))) cells.set(key(r), []);
  cells.get(key(r))!.push(r);
}

const POINT_ORDER = ['K0', 'K1', 'K2', 'K2W', 'K3', 'K4'];
const cellOut = [...cells.values()]
  .map((runs) => {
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
      recoveryMedianSec: median(rec),
      recoveryMaxSec: rec.length ? round1(Math.max(...rec)) : null,
      sameToolCallIdOnReplay: runs.filter((r) => r.refundToolStarts > 1 && r.distinctRefundToolCallIds === 1).length,
      refundToolRanTwice: runs.filter((r) => r.refundToolStarts > 1).length,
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
      failedStepRequestsMedian: median(runs.map((r) => r.failedStepRequests)),
      failedStepRequestSpanMsMax: Math.max(...runs.map((r) => r.failedStepRequestSpanMs)),
      runTags: runs.map((r) => r.runTag),
    };
  })
  .sort(
    (a, b) =>
      a.config.localeCompare(b.config) ||
      POINT_ORDER.indexOf(a.point) - POINT_ORDER.indexOf(b.point) ||
      b.arm.localeCompare(a.arm),
  );

const meta = {
  generatedAt: new Date().toISOString(),
  ranOn: 'Docker (Postgres 16, Redis 7) and Node 24 on one Linux PC, all stacks side by side',
  firstRunAt: new Date(Math.min(...all.map((r) => r.t0))).toISOString(),
  lastRunAt: new Date(Math.max(...all.map((r) => r.tEnd))).toISOString(),
  totalRuns: all.filter((r) => !isCapture(r.stack)).length,
  captureRuns: all.filter((r) => isCapture(r.stack)).length,
  deadlineSec: 45,
  settleSec: { single: 5, split: 10 },
};

writeFileSync(join(outDir, 'results.json'), JSON.stringify({ meta, cells: cellOut }, null, 2) + '\n');
for (const s of stacks) {
  const runs = all.filter((r) => r.stack === s).map(({ client, ...r }) => ({ ...r, clientStreamError: client?.error ?? null }));
  writeFileSync(join(outDir, 'runs', `${s}.json`), JSON.stringify(runs, null, 2) + '\n');
}

// Headline: the K2 window, split config.
const cell = (config: string, arm: string, point: string) => cellOut.find((c) => c.config === config && c.arm === arm && c.point === point)!;
const h = {
  workerDies: { unguarded: cell('split', 'unguarded', 'K2W'), guarded: cell('split', 'guarded', 'K2W') },
  apiDies: { unguarded: cell('split', 'unguarded', 'K2'), guarded: cell('split', 'guarded', 'K2') },
  single: { unguarded: cell('single', 'unguarded', 'K2'), guarded: cell('single', 'guarded', 'K2') },
};
const pick = (c: any) => ({ runs: c.runs, paidTwice: c.paidTwice, right: c.right, refundedNotTold: c.refundedNotTold, refunds: c.refunds });
writeFileSync(
  join(outDir, 'headline.json'),
  JSON.stringify(
    {
      window: 'K2: the payment service answered 200, the tool has not returned',
      splitWorkerDies: { unguarded: pick(h.workerDies.unguarded), guarded: pick(h.workerDies.guarded) },
      splitApiDies: { unguarded: pick(h.apiDies.unguarded), guarded: pick(h.apiDies.guarded) },
      single: { unguarded: pick(h.single.unguarded), guarded: pick(h.single.guarded) },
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
    payments: paysByStack.get(stack)!.filter((p) => p.runTag === runTag).map((p) => ({ ...p, ms: p.t - r.t0 })),
    replyLog: repliesByStack.get(stack)!.filter((p) => p.runTag === runTag).map((p) => ({ ...p, ms: p.t - r.t0 })),
    ledgerRows: (r.ledgerRows ?? []).map((l: any) => ({
      ...l,
      startedMs: l.started_ms ? Number(l.started_ms) - r.t0 : null,
      doneMs: l.done_ms ? Number(l.done_ms) - r.t0 : null,
    })),
  };
}
const firstTag = (config: string, arm: string, point: string) => cell(config, arm, point).runTags[0];
const stackOf = (tag: string) => all.find((r) => r.runTag === tag)!.stack;
const captureStacks = stacks.filter(isCapture);
const tl: Record<string, unknown> = {};
for (const [name, config, point] of [
  ['splitWorker', 'split', 'K2W'],
  ['single', 'single', 'K2'],
  ['splitApi', 'split', 'K2'],
] as const) {
  const u = firstTag(config, 'unguarded', point);
  // Guarded timelines come from the capture run when there is one, because it also saved the ledger rows.
  const cap = all.find((r) => captureStacks.includes(r.stack) && r.config === config && r.point === point && r.arm === 'guarded');
  const g = cap?.runTag ?? firstTag(config, 'guarded', point);
  tl[name] = { unguarded: timeline(stackOf(u), u), guarded: timeline(stackOf(g), g) };
}
writeFileSync(join(outDir, 'timelines.json'), JSON.stringify(tl, null, 2) + '\n');
console.log(`stacks=${stacks.length} runs=${all.length} cells=${cellOut.length}`);
for (const c of cellOut)
  console.log(
    `${c.config.padEnd(6)} ${c.arm.padEnd(9)} ${c.point.padEnd(3)} n=${c.runs} right=${c.right} twice=${c.paidTwice} notTold=${c.refundedNotTold} ${JSON.stringify(c.statuses)} rec=${c.recoveryMedianSec}/${c.recoveryMaxSec} sameId=${c.sameToolCallIdOnReplay} guard=${JSON.stringify(c.guard)} failSpan=${c.failedStepRequestSpanMsMax}`,
  );
