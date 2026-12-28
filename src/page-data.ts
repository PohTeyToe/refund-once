// Everything the page counts or replays, boiled down from data/ when it is built (vite.config.ts), so that
// the browser doesn't have to load the full results. No imports the tests' plain Node can't follow.
import { ARMS, CONFIGS } from './guards.ts';

/** The guards and failures a visitor can play. */
export const PLAYED = { unguarded: ['K1', 'KP', 'K2'], key: ['K2', 'OLD', 'DUP'], order: ['K2', 'OLD', 'DUP'] };
export type Replayed = Record<string, Record<string, { refunds: number[]; goneMs: (number | null)[] }>>;

type Cell = { config: string; arm: string; point: string; runs: number; paidTwice: number };
type Case = { id: string; arms: Record<string, { orders: number; once: number; twice: number; never: number; forAPerson: number }> };
export type Run = { framework: string; refunds: number; goneMs: number | null };
export type Tally = { runs: number; twice: number };
export type PageData = {
  /** In the order they are replayed: the frameworks take turns. */
  runs: Record<string, Run[]>;
  cases: Record<string, Case['arms']>;
  /** Per framework and guard, over every crash that was run. Null: that guard can't be built in it. */
  heaps: { framework: string; arms: Record<string, Tally | null> }[];
};

export function pageData(results: { cells: Cell[] }, cases: { cases: Case[] }, replayed: { cells: Replayed }): PageData {
  const frameworks = CONFIGS.filter((f) => results.cells.some((c) => c.config === f.id));
  const runs: PageData['runs'] = {};
  for (const [key, by] of Object.entries(replayed.cells)) {
    runs[key] = [];
    const longest = Math.max(...Object.values(by).map((r) => r.refunds.length));
    for (let i = 0; i < longest; i++)
      for (const f of frameworks) if (by[f.id] && i < by[f.id].refunds.length) runs[key].push({ framework: f.label, refunds: by[f.id].refunds[i], goneMs: by[f.id].goneMs[i] });
  }
  return {
    runs,
    cases: Object.fromEntries(cases.cases.filter((c) => ['expired-key', 'service-stays-down'].includes(c.id)).map((c) => [c.id, c.arms])),
    heaps: frameworks.map((f) => ({
      framework: f.label,
      arms: Object.fromEntries(
        ARMS.map((a) => {
          const cs = results.cells.filter((c) => c.config === f.id && c.arm === a.id);
          const sum = (k: 'runs' | 'paidTwice') => cs.reduce((n, c) => n + c[k], 0);
          return [a.id, cs.length ? { runs: sum('runs'), twice: sum('paidTwice') } : null];
        }),
      ),
    })),
  };
}
