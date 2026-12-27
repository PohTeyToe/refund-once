// Typed access to the files in data/. The page computes nothing it can't trace back here.
import resultsJson from '../data/results.json';
import headlineJson from '../data/headline.json';
import timelinesJson from '../data/timelines.json';
import versionsJson from '../data/versions.json';
import findingsJson from '../data/findings.json';
import replaysJson from '../data/replays.json';
import ordersJson from '../data/orders.json';
import newResultsJson from '../data/1.91.0/results.json';
import newHeadlineJson from '../data/1.91.0/headline.json';
import newReplaysJson from '../data/1.91.0/replays.json';
import frameworksJson from '../data/frameworks/results.json';
import casesJson from '../data/frameworks/cases.json';
import type { ReplayCell } from './replay';

export type Cell = {
  config: 'single' | 'split' | 'langgraph' | 'temporal';
  arm: 'unguarded' | 'key' | 'guarded' | 'order';
  point: string;
  runs: number;
  killFired: number;
  killedRoles: string[];
  finished: number;
  right: number;
  statuses: Record<string, number>;
  refunds: number[];
  replies: number[];
  finishedRuns: boolean[];
  paidTwice: number;
  refundedNotTold: number;
  /** Finished with one refund, however many replies. In the framework runs only. */
  refundedOnce?: number;
  toldTwice?: number;
  recoveryMedianSec: number | null;
  recoveryMaxSec: number | null;
  sameToolCallIdOnReplay: number;
  refundToolRanTwice: number;
  /** KM: the first answer was lost, so the model gave its refund a second tool call id. Not in the first set. */
  askedAgainWithNewId?: number;
  guard: { reuse: number; reconciled: number; unknown: number; replayedByKey: number };
  blip: { allThree503: number; allThree503Dropped: number; fewer503: number; fewer503Finished: number };
  failedStepRequestsMedian: number | null;
  failedStepRequestSpanMsMax: number;
  apiCrash: Record<string, any> | null;
  runTags: string[];
};

export type Ev = { t: number; ms: number; role: string; ev: string; [k: string]: any };
export type Timeline = {
  runTag: string;
  stack: string;
  status: string;
  refunds: number;
  replies: number;
  finishedMs: number | null;
  events: Ev[];
  payments: Record<string, any>[];
  replyLog: Record<string, any>[];
  ledgerRows: Record<string, any>[];
};

export type Results = { meta: Record<string, any>; cells: Cell[]; variants: (Cell & { stack: string })[] };
export const results = resultsJson as unknown as Results;
export const headline = headlineJson as Record<string, any>;
export const timelines = timelinesJson as unknown as Record<string, { unguarded: Timeline; guarded: Timeline }>;
export const versions = versionsJson;
export const findings = findingsJson as Record<string, any>;
const replaysData = replaysJson as unknown as { apiReadyAfterKillMs: number[]; cells: Record<string, ReplayCell> };
export const replays = replaysData.cells;
/** When the restarted API answered again, per API-crash run, in ms after the kill. */
export const apiReadyAfterKillMs = replaysData.apiReadyAfterKillMs;
export const orders = ordersJson.orders;

// The same bench on two Mastra releases. `results`, `headline` and `replays` above are the first
// set, the one the findings are about; the second repeats it on the release that carries the fix.
export const RELEASES = ['1.89.0', '1.91.0'] as const;
export type Release = (typeof RELEASES)[number];
export const byRelease: Record<Release, { results: Results; headline: Record<string, any>; replays: Record<string, ReplayCell>; raw: string; date: string }> = {
  '1.89.0': { results, headline, replays, raw: 'data/raw', date: results.meta.firstRunAt.slice(0, 10) },
  '1.91.0': {
    results: newResultsJson as unknown as Results,
    headline: newHeadlineJson as Record<string, any>,
    replays: (newReplaysJson as unknown as { cells: Record<string, ReplayCell> }).cells,
    raw: 'data/1.91.0/raw',
    date: (newResultsJson as unknown as Results).meta.firstRunAt.slice(0, 10),
  },
};

export const cell = (config: string, arm: string, point: string, release: Release = '1.89.0') =>
  byRelease[release].results.cells.find((c) => c.config === config && c.arm === arm && c.point === point);

export const POINTS: { id: string; label: string; desc: string; configs: ('single' | 'split')[] }[] = [
  { id: 'KM', label: 'KM', desc: "Model asked for the refund; its answer isn't saved yet.", configs: ['single', 'split'] },
  { id: 'K1', label: 'K1', desc: 'Model asked for the refund; issue_refund started, nothing paid yet.', configs: ['single', 'split'] },
  { id: 'K2', label: 'K2', desc: 'Payment service said 200; the tool has not returned. The process running the step dies.', configs: ['single', 'split'] },
  { id: 'K2W', label: 'K2, worker', desc: 'Same window, but the worker that sent the step to the API dies instead.', configs: ['split'] },
  { id: 'K3', label: 'K3', desc: 'Refund result saved; the reply to the customer not sent yet.', configs: ['single', 'split'] },
  { id: 'K4', label: 'K4', desc: 'No kill: the API answers 503 for 150 ms while issue_refund runs (the #33137 shape).', configs: ['split'] },
];

export const COLS = [
  { config: 'single', arm: 'unguarded', label: 'Single process, unguarded' },
  { config: 'single', arm: 'guarded', label: 'Single process, guarded' },
  { config: 'split', arm: 'unguarded', label: 'Split workers, unguarded' },
  { config: 'split', arm: 'guarded', label: 'Split workers, guarded' },
] as const;

export const fmtSec = (s: number | null) => (s == null ? 'n/a' : `${s.toFixed(1)}\u00a0s`);

// The same crashes on Mastra, LangGraph and Temporal with four guards, and the cases that run the
// refund code alone.
export const frameworks = frameworksJson as unknown as Results;
type Case = { id: string; what: string; arms: Record<string, { orders: number; once: number; twice: number; never: number }> };
export const cases = casesJson as unknown as { ranOn: string; cases: Case[] };
