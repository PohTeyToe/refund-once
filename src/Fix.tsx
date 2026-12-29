import { useState, type ReactNode } from 'react';
import data from '../data/frameworks/cases.json' with { type: 'json' };
import { PROTECTIONS, type Arm } from './model';

type Count = { orders: number; once: number; twice: number; never: number; forAPerson: number };
const CASES = (data as { cases: { id: string; arms: Record<string, Count> }[] }).cases;
export const NAMES: Record<string, string> = {
  'two-workers': 'Two agents pay at once',
  'slow-service': 'Slow payment, then a crash',
  'other-amount': 'AI changes the amount',
  'expired-key': 'ID expired, 25 hours later',
  'answer-lost': 'The answer gets lost',
  'service-down': 'Payments down for 3 seconds',
  'service-stays-down': 'Payments stay down',
  'ledger-down': 'Database fails after paying',
};
const CODE: Record<string, [string, string, string]> = {
  unguarded: ['await payments.refund(\n  { orderId, amount },\n);', '', ''],
  key: ['await payments.refund(\n  { orderId, amount },\n  {\n    idempotencyKey:\n      ', '`refund:${orderId}:${toolCallId}`', ',\n  },\n);'],
  order: ['const earlier =\n  await payments.findRefund({ orderId });\nif (earlier) return earlier;\n\nawait payments.refund(\n  { orderId, amount },\n  {\n    idempotencyKey:\n      ', '`refund:${orderId}`', ',\n  },\n);'],
};
const SAYS: Record<string, ReactNode> = {
  unguarded: 'Runs twice, pays twice.',
  key: 'The same request pays once. A new request for the same order pays again.',
  order: 'One refund per order, in every case tested.',
};
/** How a case ended for all of its 20 orders: one coin, two coins or none. */
function Coins({ of }: { of: Count }) {
  const end = of.never ? 'Not paid' : of.twice ? 'Paid twice' : 'Paid once';
  return <span className="coins" title={of.never && of.forAPerson ? `${end}, left for a person` : end}><span className="hide">{end}</span>{of.never ? <i className="none" /> : <><i className={of.twice ? 'twice' : ''} />{of.twice > 0 && <i className="twice" />}</>}</span>;
}

export function Fix() {
  const [arm, setArm] = useState<Arm>('order');
  const [copied, setCopied] = useState(false);
  const code = CODE[arm];
  const copy = () => navigator.clipboard.writeText(code.join('')).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1600); }, () => {});
  return (
    <div className="fix">
      <h1>Give the refund one ID per order</h1>
      <div className="two">
        <section>
          <div className="tabs" role="group" aria-label="Protection">
            {PROTECTIONS.map((p) => <button key={p.id} type="button" aria-pressed={arm === p.id} onClick={() => { setArm(p.id); setCopied(false); }}>{p.name}</button>)}
          </div>
          <div className="snippet">
            <pre><code>{code[0]}{code[1] && <mark>{code[1]}</mark>}{code[2]}</code></pre>
            <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
          <p className="says">{SAYS[arm]}</p>
          <p className="small">Shortened. The <a href="https://github.com/PohTeyToe/refund-once/blob/main/bench/src/agent/refund.ts">tested code</a> also keeps a ledger, checks the amount and waits out an outage. For partial refunds, use the ID of the return.</p>
        </section>
        <section>
          <h2>When the payment goes wrong</h2>
          <p className="small">The tested code on its own, without an agent</p>
          <table className="cases">
            <thead><tr><td />{PROTECTIONS.map((p) => <th key={p.id} scope="col">{p.name}</th>)}</tr></thead>
            <tbody>
              {CASES.map((c) => <tr key={c.id}><th scope="row">{NAMES[c.id] ?? c.id}</th>{PROTECTIONS.map((p) => <td key={p.id} className={arm === p.id ? 'here' : ''}><Coins of={c.arms[p.id]} /></td>)}</tr>)}
            </tbody>
          </table>
          <p className="legend" aria-hidden="true"><span className="coins"><i /></span>Paid once<span className="coins"><i className="twice" /><i className="twice" /></span>Paid twice<span className="coins"><i className="none" /></span>Not paid</p>
        </section>
      </div>
    </div>
  );
}
