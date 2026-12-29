// Every number on the page comes from here, counted from the recorded runs. No DOM, so the tests can read it.
import data from '../data/frameworks/runs.json' with { type: 'json' };

export type Step = 'paid' | 'refused' | 'crash' | 'restored' | 'up' | 'found' | 'reply' | 'again' | 'done';
export type Arm = 'unguarded' | 'key' | 'guarded' | 'order';
export type Point = 'K2' | 'KP' | 'OLD' | 'DUP' | 'KM' | 'K1' | 'K3' | 'KR' | 'K0';
export type Run = {
  id: number;
  config: string;
  arm: Arm;
  point: Point;
  n: number;
  owed: number;
  paid: number;
  steps: { t: number; step: Step }[];
};

export const FRAMEWORKS = [
  { id: 'single', name: 'Mastra', full: 'Mastra 1.91.0' },
  { id: 'langgraph', name: 'LangGraph', full: 'LangGraph.js 1.8.2' },
  { id: 'temporal', name: 'Temporal', full: 'Temporal TypeScript SDK 1.28.0' },
  { id: 'crewai', name: 'CrewAI', full: 'CrewAI 1.15.56' },
  { id: 'pydantic-ai', name: 'Pydantic AI', full: 'Pydantic AI 2.84.0 with DBOS 3.9.0' },
  { id: 'openai-agents', name: 'OpenAI Agents', full: 'OpenAI Agents SDK 0.24.0 on Temporal' },
  { id: 'ai-sdk', name: 'Vercel AI SDK', full: 'Vercel AI SDK 7.1.21 on the Workflow SDK' },
];
export const frameworkName = (id: string) => FRAMEWORKS.find((f) => f.id === id)!.name;

export const ARM_NAMES: Record<Arm, string> = {
  unguarded: 'No protection', key: 'One ID per request', guarded: 'One ID per request, and a ledger', order: 'One ID per order',
};
export const PROTECTIONS = (['unguarded', 'key', 'order'] as Arm[]).map((id) => ({ id, name: ARM_NAMES[id] }));

export const SITUATIONS: { id: Point; name: string }[] = [
  { id: 'K2', name: 'Crash right after paying' },
  { id: 'KP', name: 'Crash while paying' },
  { id: 'OLD', name: 'Old backup restored' },
  { id: 'DUP', name: 'Customer asks twice' },
  { id: 'K1', name: 'Crash just before paying' },
  { id: 'KM', name: 'Crash before the request is saved' },
  { id: 'K3', name: 'Crash after saving the refund' },
  { id: 'KR', name: 'Crash after the reply' },
];
/** The crashes that never paid twice, whatever the protection. The scoreboard shows them as one. */
export const HARMLESS: Point[] = ['K1', 'KM', 'K3', 'KR'];
export const situationName = (id: Point) => (id === 'K0' ? 'Nothing goes wrong' : SITUATIONS.find((s) => s.id === id)!.name);

const { configs, arms, points, steps } = data as { configs: string[]; arms: Arm[]; points: Point[]; steps: Step[] };
export const RUNS: Run[] = (data.runs as [number, number, number, number, number, number, number[]][]).map(([c, a, p, n, , owed, flat], id) => {
  const mine: Run['steps'] = [];
  for (let i = 0; i < flat.length; i += 2) mine.push({ t: flat[i], step: steps[flat[i + 1]] });
  return {
    id, config: configs[c], arm: arms[a], point: points[p], n, owed,
    paid: owed * mine.filter((s) => s.step === 'paid').length,
    steps: mine,
  };
});

export type Tally = { runs: number; twice: number; owed: number; paid: number };
export const tally = (runs: Run[]): Tally =>
  runs.reduce((s, r) => ({ runs: s.runs + 1, twice: s.twice + (r.paid > r.owed ? 1 : 0), owed: s.owed + r.owed, paid: s.paid + r.paid }), { runs: 0, twice: 0, owed: 0, paid: 0 });

export const pick = (framework: string, arm?: Arm, point?: Point) =>
  RUNS.filter((r) => (framework === 'all' || r.config === framework) && (!arm || r.arm === arm) && (!point || r.point === point));

/** The frameworks that were run with all three protections, so their money can be compared. CrewAI has no ID for a request. */
export const COMPARED = FRAMEWORKS.filter((f) => PROTECTIONS.every((p) => RUNS.some((r) => r.config === f.id && r.arm === p.id)));
/** Money sent on top of what was owed, added up run after run: a list for each group of situations. */
export const extra = (arm: Arm, groups: Point[][]): number[][] => {
  let sum = 0;
  return groups.map((g) => COMPARED.flatMap((f) => g.flatMap((p) => pick(f.id, arm, p))).map((r) => (sum += r.paid - r.owed)));
};

export const money = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dollars = (cents: number) => `$${Math.round(cents / 100).toLocaleString('en-US')}`;
export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The steps of a situation in the order they are drawn, the same for every protection. */
type Column = { name: string; step: Step | 'pays again?'; nth: number };
const col = (name: string, step: Column['step'], nth = 0): Column => ({ name, step, nth });
const PAYS = col('Pays', 'paid'), CRASH = col('Crash', 'crash'), UP = col('Restarts', 'up'), AGAIN = col('Pays again?', 'pays again?');
const TELLS = col('Tells customer', 'reply'), TELLS_AGAIN = col('Tells again', 'reply', 1);
const COLUMNS: Record<Point, Column[]> = {
  K0: [PAYS, TELLS],
  KM: [CRASH, UP, PAYS, TELLS],
  K1: [CRASH, UP, PAYS, TELLS],
  KP: [CRASH, col('Money arrives', 'paid'), UP, AGAIN, TELLS],
  K2: [PAYS, CRASH, UP, AGAIN, TELLS],
  K3: [PAYS, CRASH, UP, TELLS],
  KR: [PAYS, TELLS, CRASH, UP, TELLS_AGAIN],
  OLD: [PAYS, CRASH, col('Old backup', 'restored'), UP, AGAIN, TELLS],
  DUP: [PAYS, TELLS, col('Asks again', 'again'), AGAIN, TELLS_AGAIN],
};
export const columns = (point: Point) => COLUMNS[point];

export type Cell = { step: Step; t: number; second: boolean };
/** The recorded steps of one run, one for each column. */
export const cells = (run: Run): Cell[] =>
  columns(run.point).map((c) => {
    const hit = c === AGAIN
      ? run.steps.find((s) => s.step === 'refused' || s.step === 'found') ?? run.steps.filter((s) => s.step === 'paid')[1]
      : run.steps.filter((s) => s.step === c.step)[c.nth];
    if (!hit) throw new Error(`Run ${run.id} has no step for "${c.name}"`);
    return { ...hit, second: c.nth > 0 || (c === AGAIN && hit.step === 'paid') };
  });

/** Why a run ended the way it did. */
export function why(point: Point, arm: Arm): string {
  const guarded = arm === 'key' || arm === 'guarded';
  if (point === 'K0') return 'Nothing went wrong, so the customer is paid once.';
  if (point === 'K2' || point === 'KP')
    return arm === 'unguarded' ? 'The agent never saved that it had paid. After the restart it pays again.'
      : arm === 'key' ? 'After the restart the agent sends the same ID, so the money isn’t sent again.'
        : 'After the restart the code finds the earlier refund and doesn’t pay.';
  if (point === 'OLD')
    return arm === 'order' ? 'The AI asks for a new refund, but the order is the same. The code finds the refund and doesn’t pay.'
      : `The backup is from before the refund. The AI asks for it again${guarded ? ' under a new ID' : ''}, and the money goes out twice.`;
  if (point === 'DUP')
    return arm === 'order' ? 'The second message is about the same order. The code finds the refund and doesn’t pay.'
      : guarded ? 'The second message is a new request with a new ID, so it’s paid again.' : 'The agent treats the second message as a new refund and pays again.';
  if (point === 'KR') return 'The money goes out once, but the customer gets the same reply twice. No protection here covers the reply.';
  if (point === 'K3') return 'The refund was saved before the crash, so the agent only has to reply.';
  return 'Nothing had been paid when it crashed, so the refund after the restart is the first one.';
}
