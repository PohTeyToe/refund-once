import { cases, frameworks, type Cell } from './data';

// The same failures against four ways to stop a second refund. The crash rows add up the runs on
// Mastra, LangGraph and Temporal; the others run the refund code alone. Counts from data/frameworks/.
const ARMS = [
  { id: 'unguarded', label: 'No key' },
  { id: 'key', label: 'Key from the tool call id' },
  { id: 'guarded', label: 'The same key, plus a ledger' },
  { id: 'order', label: 'Key from the order' },
] as const;

const CONFIGS = [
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

const cellsOf = (point: string, arm: string) => frameworks.cells.filter((c) => c.point === point && c.arm === arm);
const sum = (cs: Cell[], k: 'runs' | 'paidTwice' | 'refundedOnce' | 'toldTwice') => cs.reduce((n, c) => n + (c[k] ?? 0), 0);

function Count({ runs, twice, once, split }: { runs: number; twice: number; once: number; split?: string }) {
  const [n, tone, what] = twice ? [twice, 'red', 'refunded twice'] : [once, once === runs ? 'green' : 'red', 'refunded once'];
  return (
    <>
      <b className={tone}>
        {n}/{runs}
      </b>{' '}
      {what}
      {split ? <span className="small muted"> ({split})</span> : null}
    </>
  );
}

function CrashCell({ point, arm }: { point: string; arm: string }) {
  const cs = cellsOf(point, arm);
  const twice = sum(cs, 'paidTwice');
  // Say which framework only when they differ.
  const uneven = twice > 0 && twice < sum(cs, 'runs');
  const split = uneven ? CONFIGS.map((f) => `${f.label} ${cs.find((c) => c.config === f.id)?.paidTwice ?? 0}`).join(', ') : undefined;
  return <Count runs={sum(cs, 'runs')} twice={twice} once={sum(cs, 'refundedOnce')} split={split} />;
}

const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

export function Guards() {
  const pk = frameworks.meta.packages as Record<string, string>;
  const kr = frameworks.cells.filter((c) => c.point === 'KR');
  const instant = (stack: string) => frameworks.variants.find((v) => v.stack.includes(stack))!;
  const [bg, sync, order] = ['key-variant-instant-async', 'key-variant-instant-sync', 'order-variant-instant-async'].map(instant);
  const rows: { id: string; what: string; crash: boolean }[] = [
    ...Object.entries(CRASHES).map(([id, what]) => ({ id, what, crash: true })),
    ...cases.cases.map((c) => ({ id: c.id, what: c.what, crash: false })),
  ];
  return (
    <>
      <p className="lede prose">
        The usual advice is to send the payment service an idempotency key made from the model's tool call id. That covers a repeat of the
        same tool call. It doesn't cover a new tool call for the same refund, and Stripe can forget a key after 24 hours. So I added one more guard, with a key made from the
        order, and ran everything again on Mastra {pk['@mastra/core']}, LangGraph {pk['@langchain/langgraph']} and Temporal{' '}
        {pk['@temporalio/worker']} ({frameworks.meta.firstRunAt.slice(0, 10)}).
      </p>
      <table className="board compare guards">
        <thead>
          <tr>
            <th>What goes wrong</th>
            {ARMS.map((a) => (
              <th key={a.id} className="cfg">
                {a.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">
                <span className="kdesc">{r.what}</span>
              </th>
              {ARMS.map((a) => {
                const c = r.crash ? null : cases.cases.find((x) => x.id === r.id)!.arms[a.id];
                return (
                  <td key={a.id}>
                    <span className="cell-label">{a.label}</span>
                    <span>{c ? <Count runs={c.orders} twice={c.twice} once={c.once} /> : <CrashCell point={r.id} arm={a.id} />}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted prose">
        The first {Object.keys(CRASHES).length} rows are whole agent runs, {cellsOf('K2', 'key')[0].runs} per framework. The rest run the refund code alone, in real
        processes against Postgres and the mock payment service. The model and the payment service each took 250 ms to answer in the agent runs.
      </p>
      <p className="prose">
        <strong>What the order key does.</strong> The ledger row and the key belong to the order, so a new tool call finds the first one. Before
        paying, it asks the payment service whether this order already has a refund, which still works when the key has expired or the database
        lost its row. If the amounts differ or the service can't say, it pays nothing and hands over to a person.
      </p>
      <p className="prose">
        <strong>What it costs.</strong> This store refunds an order in full, once. With partial refunds the key has to name the return as well, or
        it would block the second one. And only the refund is guarded: when the process died right after the reply, the customer got it twice in{' '}
        {sum(kr, 'toldTwice')} of {sum(kr, 'runs')} runs.
      </p>
      <p className="prose">
        <strong>LangGraph saves in the background.</strong> By default the next step can start before the last one is stored, which{' '}
        <Ext href="https://docs.langchain.com/oss/javascript/langgraph/checkpointers#durability-modes">its docs call a small risk</Ext>. With a
        model and a payment service that answer at once, the crash won that race: the restarted run asked the model again, got a new tool call
        id, and the tool call key paid twice in {bg.paidTwice} of {bg.runs} runs. With <code>durability: 'sync'</code> it was {sync.paidTwice} of{' '}
        {sync.runs}, and with the order key {order.paidTwice} of {order.runs}. At 250 ms per answer it didn't happen.
      </p>
    </>
  );
}
