// Everything the page counts or replays, boiled down from data/ when it is built (vite.config.ts), so that
// the browser doesn't have to load the full results. No imports the tests' plain Node can't follow.
import { ARMS, CONFIGS } from './guards.ts';

/** The guards the page shows. The README has the one with a ledger as well: here it ends like the plain key. */
export const SHOWN = ARMS.filter((a) => a.id !== 'guarded');
/** The two accidents the seven go through on the page (src/row.ts): a crash right after the payment, and the same thing
 *  handed in twice. A restart from older saved state is only told to programmers. */
export const ACCIDENTS = ['K2', 'DUP'] as const;
export type Accident = (typeof ACCIDENTS)[number];
const TOLD = ['K2', 'DUP', 'OLD'];

type Cell = { config: string; arm: string; point: string; runs: number; paidTwice: number; refundedOnce: number; refunds: number[] };
type Count = { orders: number; once: number; twice: number; never: number; forAPerson: number };
export type Tally = { runs: number; twice: number };
/** Runs that paid twice, runs that paid once, and all of them. */
export type Ending = [twice: number, once: number, runs: number];
export type Robot = { name: string; arms: Record<string, Record<string, Ending> | null> };
export type PageData = {
  /** The seven, and how each run ended, per guard and accident. Null: not tested, because it doesn't give a tool the id that guard needs. */
  robots: Robot[];
  /** How often each agent run paid, all seven together. */
  runs: Record<string, number[]>;
  /** The payment service stays down: the refund code alone, without an agent. */
  down: Count;
  /** A plain crash with a model and a payment service that answer at once: where the key per request paid twice. */
  instant: (Tally & { framework: string })[];
  /** Per framework and guard, every run that was crashed or asked twice. Null: not tested, because it doesn't give a tool the id that guard needs. */
  heaps: { framework: string; arms: Record<string, Tally | null> }[];
};
/** One guard over all frameworks. */
export const total = (heaps: PageData['heaps'], arm: string): Tally =>
  heaps.reduce((sum, h) => ({ runs: sum.runs + (h.arms[arm]?.runs ?? 0), twice: sum.twice + (h.arms[arm]?.twice ?? 0) }), { runs: 0, twice: 0 });

export function pageData(results: { cells: Cell[]; variants: (Cell & { stack: string })[] }, cases: { cases: { id: string; arms: Record<string, Count> }[] }): PageData {
  // Runs that repeat another crash over again are not counted twice (`repeats` in guards.ts).
  const cells = results.cells.filter((c) => !CONFIGS.find((f) => f.id === c.config)?.repeats?.includes(c.point));
  const frameworks = CONFIGS.filter((f) => cells.some((c) => c.config === f.id));
  return {
    robots: frameworks.map((f) => ({
      name: f.label,
      arms: Object.fromEntries(
        SHOWN.map((a) => {
          const cs = ACCIDENTS.map((point) => cells.find((c) => c.config === f.id && c.arm === a.id && c.point === point));
          return [a.id, cs.some(Boolean) ? Object.fromEntries(cs.map((c) => [c!.point, [c!.paidTwice, c!.refundedOnce, c!.runs]])) : null];
        }),
      ),
    })),
    runs: Object.fromEntries(
      SHOWN.flatMap(({ id }) => TOLD.map((point) => [`${id}|${point}`, cells.filter((c) => c.arm === id && c.point === point).flatMap((c) => c.refunds)])),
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
