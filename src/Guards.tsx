import { cases, frameworks, type Cell } from './data';
import { ARMS, crashCount, CRASHES, type Count as Counted } from './guards';

// The same failures against four ways to stop a second refund. The crash rows add up the runs on
// Mastra, LangGraph and Temporal; the others run the refund code alone. Counts from data/frameworks/.
const cellsOf = (point: string, arm: string) => frameworks.cells.filter((c) => c.point === point && c.arm === arm);
const sum = (cs: Cell[], k: 'runs' | 'toldTwice') => cs.reduce((n, c) => n + (c[k] ?? 0), 0);

function Count({ runs, twice, once, split }: Counted) {
  const [n, tone, what] = twice ? [twice, 'red', 'twice'] : [once, once === runs ? 'green' : 'red', 'once'];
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
  const counts = (id: string) => {
    const c = cases.cases.find((x) => x.id === id);
    return ARMS.map((a) => {
      const r = c?.arms[a.id];
      return r ? { runs: r.orders, twice: r.twice, once: r.once, split: '' } : crashCount(frameworks.cells, id, a.id);
    });
  };
  const all = [...Object.entries(CRASHES).map(([id, what]) => ({ id, what })), ...cases.cases].map((r) => ({ ...r, counts: counts(r.id) }));
  // A failure that refunds once even without a key says nothing about the guards, so it gets a line, not a row.
  const rows = all.filter((r) => r.counts.some((c) => c.twice));
  const harmless = all.filter((r) => CRASHES[r.id] && !r.counts.some((c) => c.twice));
  const [down, gone] = ['service-down', 'service-stays-down'].map((id) => cases.cases.find((c) => c.id === id)!);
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
            <th>What goes wrong, and how often the customer was refunded</th>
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
              {ARMS.map((a, i) => (
                <td key={a.id}>
                  <span className="cell-label">{a.label}</span>
                  <span>
                    <Count {...r.counts[i]} />
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted prose">
        The first {rows.filter((r) => CRASHES[r.id]).length} rows are whole agent runs, {cellsOf('K2', 'key')[0].runs} on each framework, with a model and a payment
        service that take 250 ms to answer. The rest run the refund code alone, in real processes against Postgres and the mock payment
        service. “Once” counts payments: when two requests overlapped, the tool call key paid once but the second request got an error the
        agent has to handle.
      </p>
      <p className="prose">
        <strong>Where no refund guard was needed.</strong> With or without a key, every run refunded once when the process died at these points:{' '}
        {harmless.map((r) => r.what.replace(/^Dies /, '')).join('; ')}. {harmless[0].counts[0].runs} runs per point and guard.
      </p>
      <p className="prose">
        <strong>Earlier work.</strong> Sajjad Khan's <Ext href="https://arxiv.org/abs/2608.03836">Resume Means Resume</Ext> (August 2026)
        measured what five agent frameworks repeat after a crash, in more depth. This page asks the narrower question of which payment key
        recognises the repeat.
      </p>
      <p className="prose">
        <strong>What the order key does.</strong> The ledger row and the key belong to the order, so a new tool call finds the first one. Before
        paying, it asks the payment service whether this order already has a refund, which still works when the key has expired or the database
        lost its row. If the amounts differ, it pays nothing more and leaves the order for a person.
      </p>
      <p className="prose">
        <strong>When the payment service is down.</strong> The order key waits up to 14 seconds and keeps asking. After {down.what.match(/\d+ seconds/)![0]} without the
        service, {down.arms.order.once} of {down.arms.order.orders} orders were refunded once. When it stayed down, nothing was paid and {gone.arms.order.forAPerson} of{' '}
        {gone.arms.order.orders} were on the list for a person. With the other guards the tool call just fails, and what happens next is up to the agent.
      </p>
      <p className="prose">
        <strong>What it costs.</strong> This store refunds an order in full, once. With partial refunds the key has to come from the return
        instead, something before the agent has to create that return exactly once, and the payment service has to show a refund as soon as it
        is made. And only the refund is guarded: when the process died right after the reply, the customer got it twice in{' '}
        {sum(kr, 'toldTwice')} of {sum(kr, 'runs')} runs.
      </p>
      <p className="prose">
        <strong>LangGraph saves in the background.</strong> By default the next step can start before the last one is stored, which{' '}
        <Ext href="https://docs.langchain.com/oss/javascript/langgraph/checkpointers#durability-modes">its docs call a small risk</Ext>. With a
        model and a payment service that answer at once, the crash won that race: the restarted run asked the model again, got a new tool call
        id, and the tool call key paid twice in {bg.paidTwice} of {bg.runs} runs. With <code>durability: 'sync'</code> it was {sync.paidTwice} of{' '}
        {sync.runs}, and with the order key {order.paidTwice} of {order.runs}. How often depends on the machine, and at 250 ms per answer it didn't happen.
      </p>
    </>
  );
}
