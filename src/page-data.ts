// Everything the page counts or replays, boiled down from data/ when it is built (vite.config.ts), so that
// the browser doesn't have to load the full results. No imports the tests' plain Node can't follow.
import { ARMS, CONFIGS } from './guards.ts';

/** The guards the page shows. The README has the one with a ledger as well: here it ends like the plain key. */
export const SHOWN = ARMS.filter((a) => a.id !== 'guarded');
/** What a visitor can play: a crash right after the payment, and a second message. */
export const PLAYED = { unguarded: ['K2'], key: ['K2', 'DUP'], order: ['DUP'] };
/** And what it only tells programmers about: a restart from older saved state. */
const TOLD = { key: ['OLD'], order: ['OLD'] };

type Cell = { config: string; arm: string; point: string; runs: number; paidTwice: number; refunds: number[] };
type Count = { orders: number; once: number; twice: number; never: number; forAPerson: number };
export type Tally = { runs: number; twice: number };
export type PageData = {
  /** How often each agent run paid. */
  runs: Record<string, number[]>;
  /** The payment service stays down: the refund code alone, without an agent. */
  down: Count;
  /** A plain crash with a model and a payment service that answer at once: where the key per request paid twice. */
  instant: (Tally & { framework: string })[];
  /** Per framework and guard, every run that was crashed or asked twice. Null: that guard can't be built in it. */
  heaps: { framework: string; arms: Record<string, Tally | null> }[];
};
/** One guard over all frameworks. */
export const total = (heaps: PageData['heaps'], arm: string): Tally =>
  heaps.reduce((sum, h) => ({ runs: sum.runs + (h.arms[arm]?.runs ?? 0), twice: sum.twice + (h.arms[arm]?.twice ?? 0) }), { runs: 0, twice: 0 });
/** Out of 100. Never 0 when it did happen. */
export const inHundred = ({ runs, twice }: Tally) => (twice ? Math.max(1, Math.round((100 * twice) / runs)) : 0);

export function pageData(results: { cells: Cell[]; variants: (Cell & { stack: string })[] }, cases: { cases: { id: string; arms: Record<string, Count> }[] }): PageData {
  // Runs that repeat another crash over again are not counted twice (`repeats` in guards.ts).
  const cells = results.cells.filter((c) => !CONFIGS.find((f) => f.id === c.config)?.repeats?.includes(c.point));
  const frameworks = CONFIGS.filter((f) => cells.some((c) => c.config === f.id));
  return {
    runs: Object.fromEntries(
      [...Object.entries(PLAYED), ...Object.entries(TOLD)].flatMap(([arm, points]) => points.map((point) => [`${arm}|${point}`, cells.filter((c) => c.arm === arm && c.point === point).flatMap((c) => c.refunds)])),
    ),
    down: cases.cases.find((c) => c.id === 'service-stays-down')!.arms.order,
    instant: frameworks.flatMap((f) =>
      results.variants
        .filter((v) => v.config === f.id && v.arm === 'key' && v.point === 'K2' && v.stack.includes('-instant') && v.paidTwice)
        .map((v) => ({ framework: f.label, runs: v.runs, twice: v.paidTwice })),
    ),
    heaps: frameworks.map((f) => ({
      framework: f.label,
      arms: Object.fromEntries(
        SHOWN.map((a) => {
          const cs = cells.filter((c) => c.arm === a.id && c.config === f.id && c.point !== 'K0');
          const sum = (k: 'runs' | 'paidTwice') => cs.reduce((n, c) => n + c[k], 0);
          return [a.id, cs.length ? { runs: sum('runs'), twice: sum('paidTwice') } : null];
        }),
      ),
    })),
  };
}
