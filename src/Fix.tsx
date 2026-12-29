import { useState } from 'react';
import data from '../data/frameworks/cases.json' with { type: 'json' };
import { PROTECTIONS, type Arm } from './model';

type Count = { orders: number; once: number; twice: number; never: number; forAPerson: number };
const CASES = (data as { cases: { id: string; arms: Record<string, Count> }[] }).cases;
const NAMES: Record<string, string> = {
  'two-workers': 'Two copies of the agent pay at the same moment',
  'slow-service': 'The payment service is slow and the agent crashes while waiting',
  'other-amount': 'The AI asks again with a different amount',
  'expired-key': 'The agent comes back 25 hours later, when the key has expired',
  'answer-lost': 'The payment goes through, but the answer gets lost',
  'service-down': 'The payment service is down for 3 seconds',
  'service-stays-down': 'The payment service stays down',
  'ledger-down': 'The database fails right after the payment',
};
const CODE: Record<string, string> = {
  unguarded: `await payments.refund({ orderId, amount });`,
  key: `await payments.refund(
  { orderId, amount },
  { idempotencyKey: \`refund:\${orderId}:\${toolCallId}\` },
);`,
  order: `const earlier = await payments.findRefund({ orderId });
if (earlier) return earlier;

await payments.refund(
  { orderId, amount },
  { idempotencyKey: \`refund:\${orderId}\` },
);`,
};
const SAYS: Record<string, string> = {
  unguarded: 'If this line runs twice, the customer is paid twice.',
  key: 'Stops a repeat of the same request. A new request for the same order still pays again. With an AI and a payment service that answer instantly, it also paid twice after a plain crash: 8 of 20 times on LangGraph and 20 of 20 on the Vercel AI SDK.',
  order: 'One refund per order, no matter who asks, how often, or after which crash.',
};
const word = (c: Count) => (c.never ? 'Not paid' : c.twice ? 'Paid twice' : 'Paid once');

export function Fix() {
  const [arm, setArm] = useState<Arm>('order');
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(CODE[arm]).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }, () => {});
  return (
    <div className="fix">
      <h1>Make the key from the order, not from the AI’s request</h1>
      <div className="cols"><section>
      <div className="tabs" role="group" aria-label="Protection">
        {PROTECTIONS.map((p) => <button key={p.id} type="button" aria-pressed={arm === p.id} onClick={() => { setArm(p.id); setCopied(false); }}>{p.name}</button>)}
      </div>
      <div className="snippet">
        <pre><code>{CODE[arm]}</code></pre>
        <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
      <p className="says">{SAYS[arm]}</p>
      <p className="small">Shortened. The tested version also writes each refund down first, compares the amounts and waits out an outage: <a href="https://github.com/PohTeyToe/refund-once/blob/main/bench/src/agent/refund.ts">refund.ts</a>. If you give partial refunds, use the number of the return instead of the order.</p>
      </section><section>
      <h2>When the payment itself goes wrong</h2>
      <p>The same three without an AI, on 20 orders each.</p>
      <div className="scroll">
        <table className="cases">
          <thead><tr><th scope="col">What goes wrong</th>{PROTECTIONS.map((p) => <th key={p.id} scope="col">{p.name}</th>)}</tr></thead>
          <tbody>
            {CASES.map((c) => (
              <tr key={c.id}><th scope="row">{NAMES[c.id] ?? c.id}</th>
                {PROTECTIONS.map((p) => { const x = c.arms[p.id]; return <td key={p.id} className={x.twice ? 'twice' : x.never ? 'never' : 'once'}>{word(x)}{x.never > 0 && x.forAPerson > 0 ? ', left for a person' : ''}</td>; })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </section></div>
    </div>
  );
}
