// What the guard tables are made of, shared by the page, the README's test and the measuring
// workflow (bench/harness/tables.ts). No imports, so plain Node can run it.
export const ARMS = [
  { id: 'unguarded', label: 'No key' },
  { id: 'key', label: 'Key from the tool call id' },
  { id: 'guarded', label: 'The same key, plus a ledger' },
  { id: 'order', label: 'Key from the order' },
] as const;

/** A framework gets its share of every crash row by being listed here. `lacks` names the guards that
 *  can't be built in it: a CrewAI tool never learns its tool call id. `repeats` names the points that are
 *  another point over again: CrewAI's latest checkpoint is already from before the model's answer, so its
 *  older-state runs are its runs right after the payment. They are left out of that row. */
export const CONFIGS: { id: string; label: string; lacks?: string[]; repeats?: string[] }[] = [
  { id: 'single', label: 'Mastra' },
  { id: 'langgraph', label: 'LangGraph' },
  { id: 'temporal', label: 'Temporal' },
  { id: 'crewai', label: 'CrewAI', lacks: ['key', 'guarded'], repeats: ['OLD'] },
  { id: 'pydantic-ai', label: 'Pydantic AI with DBOS' },
  { id: 'openai-agents', label: 'OpenAI Agents SDK on Temporal' },
  { id: 'ai-sdk', label: 'Vercel AI SDK on the Workflow SDK' },
];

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

/** One crash and one guard, all frameworks added up. `split` names the ones that paid twice when only
 *  some did, and the ones that are not in the count: where the guard isn't possible, or the point is
 *  another one over again. */
export function crashCount(cells: Counted[], point: string, arm: string): Count {
  const repeats = CONFIGS.filter((f) => f.repeats?.includes(point));
  const cs = cells.filter((c) => c.point === point && c.arm === arm && !repeats.some((f) => f.id === c.config));
  const sum = (f: (c: Counted) => number) => cs.reduce((n, c) => n + f(c), 0);
  const [runs, twice, once] = [sum((c) => c.runs), sum((c) => c.paidTwice), sum((c) => c.refundedOnce ?? 0)];
  const uneven = new Set(cs.map((c) => c.paidTwice / c.runs)).size > 1;
  const notes = [
    ...(uneven ? CONFIGS.flatMap((f) => cs.filter((c) => c.config === f.id && c.paidTwice).map((c) => `${f.label} ${c.paidTwice}`)) : []),
    ...CONFIGS.filter((f) => f.lacks?.includes(arm)).map((f) => `not possible on ${f.label}`),
    ...repeats.filter((f) => !f.lacks?.includes(arm)).map((f) => `on ${f.label} the same as right after the payment`),
  ];
  const split = notes.join(', ');
  return { runs, twice, once, split };
}

const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
const show = (c: Count) => `${c.twice ? `**${c.twice}/${c.runs} twice**` : `${c.once}/${c.runs} once`}${c.split ? ` (${c.split})` : ''}`;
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
