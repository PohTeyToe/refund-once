// Everything the page counts or replays, boiled down from data/ when it is built (vite.config.ts), so that
// the browser doesn't have to load the full results. No imports the tests' plain Node can't follow.
import { ARMS, CONFIGS } from './guards.ts';

/** The guards the page shows. The README has the one with a ledger as well: here it ends like the plain key. */
export const SHOWN = ARMS.filter((a) => a.id !== 'guarded');
/** The guards and failures of whole agent runs that a visitor can play. */
export const PLAYED = { unguarded: ['K1', 'KP', 'K2'], key: ['K2', 'OLD', 'DUP'], order: ['K2', 'OLD', 'DUP'] };

type Cell = { config: string; arm: string; point: string; runs: number; paidTwice: number; refunds: number[] };
type Case = { id: string; arms: Record<string, { orders: number; once: number; twice: number; never: number; forAPerson: number }> };
export type Tally = { runs: number; twice: number };
export type PageData = {
  /** How often each run paid. The frameworks take turns. */
  runs: Record<string, number[]>;
  /** The refund code alone, without an agent. */
  cases: Record<string, Case['arms']>;
  /** Per framework and guard, every run that was crashed or asked twice. Null: that guard can't be built in it. */
  heaps: { framework: string; arms: Record<string, Tally | null> }[];
};

export function pageData(results: { cells: Cell[] }, cases: { cases: Case[] }): PageData {
  const frameworks = CONFIGS.filter((f) => results.cells.some((c) => c.config === f.id));
  const cellsOf = (arm: string, point?: string) => results.cells.filter((c) => c.arm === arm && (point ? c.point === point : c.point !== 'K0'));
  const runs: PageData['runs'] = {};
  for (const [arm, points] of Object.entries(PLAYED))
    for (const point of points) {
      const cells = frameworks.flatMap((f) => cellsOf(arm, point).filter((c) => c.config === f.id));
      const longest = Math.max(...cells.map((c) => c.refunds.length));
      runs[`${arm}|${point}`] = Array.from({ length: longest }, (_, i) => cells.flatMap((c) => c.refunds.slice(i, i + 1))).flat();
    }
  return {
    runs,
    cases: Object.fromEntries(cases.cases.filter((c) => ['expired-key', 'service-stays-down'].includes(c.id)).map((c) => [c.id, c.arms])),
    heaps: frameworks.map((f) => ({
      framework: f.label,
      arms: Object.fromEntries(
        SHOWN.map((a) => {
          const cs = cellsOf(a.id).filter((c) => c.config === f.id);
          const sum = (k: 'runs' | 'paidTwice') => cs.reduce((n, c) => n + c[k], 0);
          return [a.id, cs.length ? { runs: sum('runs'), twice: sum('paidTwice') } : null];
        }),
      ),
    })),
  };
}
