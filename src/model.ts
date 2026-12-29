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
  order: string;
  owed: number;
  paid: number;
  steps: { t: number; step: Step }[];
  /** From the crash to the end of the run, in ms. Null: it didn't crash. */
  recovered: number | null;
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

export const PROTECTIONS: { id: Arm; name: string; what: string }[] = [
  { id: 'unguarded', name: 'No protection', what: 'The agent just sends the refund.' },
  { id: 'key', name: 'Request key', what: 'Every request from the AI has an ID. The same ID is only paid once.' },
  { id: 'order', name: 'Order key', what: 'The order number is the ID, and the code first asks if it was refunded.' },
];
export const ARM_NAMES: Record<Arm, string> = { unguarded: 'No protection', key: 'Request key', guarded: 'Request key and ledger', order: 'Order key' };

export const SITUATIONS: { id: Point; name: string }[] = [
  { id: 'K2', name: 'Crash right after paying' },
  { id: 'KP', name: 'Crash while the payment goes through' },
  { id: 'OLD', name: 'Crash and restart from an old save' },
  { id: 'DUP', name: 'No crash, the customer asks twice' },
  { id: 'K1', name: 'Crash just before paying' },
  { id: 'KM', name: 'Crash before the request is saved' },
  { id: 'K3', name: 'Crash after the refund is saved' },
  { id: 'KR', name: 'Crash right after replying' },
];
export const situationName = (id: Point) => (id === 'K0' ? 'Nothing goes wrong' : SITUATIONS.find((s) => s.id === id)!.name);

const { configs, arms, points, steps } = data as { configs: string[]; arms: Arm[]; points: Point[]; steps: Step[] };
export const RUNS: Run[] = (data.runs as [number, number, number, number, number, number, number[]][]).map(([c, a, p, n, order, owed, flat], id) => {
  const mine: Run['steps'] = [];
  for (let i = 0; i < flat.length; i += 2) mine.push({ t: flat[i], step: steps[flat[i + 1]] });
  const crash = mine.find((s) => s.step === 'crash');
  return {
    id, config: configs[c], arm: arms[a], point: points[p], n, order: `A-${order}`, owed,
    paid: owed * mine.filter((s) => s.step === 'paid').length,
    steps: mine,
    recovered: crash ? mine[mine.length - 1].t - crash.t : null,
  };
});

export type Tally = { runs: number; twice: number; owed: number; paid: number };
export const tally = (runs: Run[]): Tally =>
  runs.reduce((s, r) => ({ runs: s.runs + 1, twice: s.twice + (r.paid > r.owed ? 1 : 0), owed: s.owed + r.owed, paid: s.paid + r.paid }), { runs: 0, twice: 0, owed: 0, paid: 0 });

export const pick = (framework: string, arm?: Arm, point?: Point) =>
  RUNS.filter((r) => (framework === 'all' || r.config === framework) && (!arm || r.arm === arm) && (!point || r.point === point));

export const money = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dollars = (cents: number) => `$${Math.round(cents / 100).toLocaleString('en-US')}`;
export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** One sentence under the question, for the chosen framework. */
export function verdict(framework: string): string {
  const tests = (arm: Arm) => tally(pick(framework, arm).filter((r) => r.point !== 'K0'));
  const [none, order] = [tests('unguarded'), tests('order')];
  const who = framework === 'all' ? 'all seven frameworks' : frameworkName(framework), n = (x: number) => x.toLocaleString('en-US');
  return `If it crashes right after paying, it can forget that it paid. Without protection ${who} paid twice in ${n(none.twice)} of ${n(none.runs)} tests. With an order key, ${order.twice ? `in ${n(order.twice)}` : 'never'}.`;
}

/** Why a run ended the way it did. */
export function why(point: Point, arm: Arm): string {
  const guarded = arm === 'key' || arm === 'guarded';
  if (point === 'K0') return 'Nothing went wrong, so the customer is paid once.';
  if (point === 'K2' || point === 'KP')
    return arm === 'unguarded' ? 'The agent never saved that it had paid. After the restart it pays again.'
      : guarded ? 'After the restart the agent sends the same ID, so the money isn’t sent again.'
        : 'After the restart the code finds the refund for this order and doesn’t pay.';
  if (point === 'OLD')
    return arm === 'order' ? 'The AI asks again under a new ID, but the order is the same. The code finds the refund and doesn’t pay.'
      : `The old save is from before the AI asked for the refund. It asks again${guarded ? ' under a new ID, the key doesn’t match' : ''} and the money goes out twice.`;
  if (point === 'DUP')
    return arm === 'order' ? 'The second message is about the same order. The code finds the refund and doesn’t pay.'
      : guarded ? 'The second message is a new request with a new ID, so the key doesn’t match and it’s paid again.' : 'The agent treats the second message as a new refund and pays again.';
  if (point === 'KR') return 'The money goes out once, but the customer gets the same reply twice. No protection here covers the reply.';
  if (point === 'K3') return 'The refund was saved before the crash, so the agent only has to reply.';
  return 'Nothing had been paid when it crashed, so the refund after the restart is the first one.';
}
