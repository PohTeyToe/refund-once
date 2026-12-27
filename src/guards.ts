// What the guard tables are made of, shared by the page, the README's test and the measuring
// workflow (bench/harness/tables.ts). No imports, so plain Node can run it.
export const ARMS = [
  { id: 'unguarded', label: 'No key' },
  { id: 'key', label: 'Key from the tool call id' },
  { id: 'guarded', label: 'The same key, plus a ledger' },
  { id: 'order', label: 'Key from the order' },
] as const;

/** A framework gets a column share in every crash row by being listed here. */
export const CONFIGS = [
  { id: 'single', label: 'Mastra' },
  { id: 'langgraph', label: 'LangGraph' },
  { id: 'temporal', label: 'Temporal' },
] as const;

export const CRASHES: Record<string, string> = {
  KM: "Dies before the model's answer is saved",
  K1: 'Dies as the refund tool starts',
  KP: 'Dies while the payment service is still working on the refund',
  K2: 'Dies right after the payment',
  K3: 'Dies after the refund is saved, before the reply',
  KR: 'Dies right after the reply is sent',
  OLD: "Dies right after the payment, then restarts from state saved before the model's answer",
  DUP: 'No crash: the customer sends the same message twice',
};

type Counted = { config: string; arm: string; point: string; runs: number; paidTwice: number; refundedOnce?: number };
type CaseCount = { orders: number; once: number; twice: number; never: number; forAPerson: number };
export type Case = { id: string; what: string; arms: Record<string, CaseCount> };
export type Count = { runs: number; twice: number; once: number; split: string };

/** One crash and one guard, all frameworks added up. Names them only when they differ. */
export function crashCount(cells: Counted[], point: string, arm: string): Count {
  const cs = cells.filter((c) => c.point === point && c.arm === arm);
  const sum = (f: (c: Counted) => number) => cs.reduce((n, c) => n + f(c), 0);
  const [runs, twice, once] = [sum((c) => c.runs), sum((c) => c.paidTwice), sum((c) => c.refundedOnce ?? 0)];
  const uneven = new Set(cs.map((c) => c.paidTwice / c.runs)).size > 1;
  const split = uneven ? CONFIGS.map((f) => `${f.label} ${cs.find((c) => c.config === f.id)?.paidTwice ?? 0}`).join(', ') : '';
  return { runs, twice, once, split };
}

const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
const show = (c: Count) => (c.twice ? `**${c.twice}/${c.runs} twice**${c.split ? ` (${c.split})` : ''}` : `${c.once}/${c.runs} once`);
const showCase = (c: CaseCount) =>
  c.never ? `${c.never}/${c.orders} not paid${c.forAPerson ? ', left for a person' : ''}` : show({ runs: c.orders, twice: c.twice, once: c.once, split: '' });
const head = [row(['What goes wrong', ...ARMS.map((a) => a.label)]), row(['---', ...ARMS.map(() => '---')])];

/** The README's two tables, one string per line. */
export const crashTable = (cells: Counted[]) => [
  ...head,
  ...Object.entries(CRASHES).map(([point, what]) => row([what, ...ARMS.map((a) => show(crashCount(cells, point, a.id)))])),
];
export const caseTable = (cases: Case[]) => [
  ...head,
  ...cases.map((c) => row([c.what, ...ARMS.map((a) => showCase(c.arms[a.id]))])),
];
