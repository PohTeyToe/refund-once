import { useState } from 'react';
import { end, feed, initialStream, liveView, type StreamState } from './agentStream';
import { orders } from './data';
import { money } from './replay';
import { Track } from './Track';

// The same agent, deployed on its own with Mastra's VercelDeployer: scripted model, no key,
// in-memory storage, the mock payment service in process. Nothing here calls a real model.
// VITE_AGENT_URL points it at a local copy of the deploy build (bench/harness/serve-vercel-local.ts).
export const AGENT_URL: string = import.meta.env.VITE_AGENT_URL ?? 'https://refund-once-agent.vercel.app';
const START = 'Hi, order A-1045 arrived damaged. Please refund it.';

export function LiveAgent() {
  const [text, setText] = useState(START);
  const [stream, setStream] = useState<StreamState>(initialStream);
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [error, setError] = useState('');

  async function run(e?: React.FormEvent) {
    e?.preventDefault();
    let s = initialStream();
    setStream(s);
    setError('');
    setState('running');
    try {
      const res = await fetch(`${AGENT_URL}/api/agents/refundAgent/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content: text.slice(0, 500) }] }),
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        s = feed(s, dec.decode(value, { stream: true }));
        setStream(s);
      }
      s = end(s);
      setStream(s);
      if (s.error) throw new Error(s.error);
      setState('done');
    } catch (err) {
      setError(String((err as Error).message ?? err));
      setState('error');
    }
  }

  const v = liveView(stream);
  const receipts = v.refundedCents.map((c, i) => ({ label: money(c), bad: i > 0 }));
  // Swap the order id in place, or put it first so the 500-character cap can never cut it off.
  const swapOrder = (id: string) =>
    setText((t) => (/\b[A-Z]-\d{4}\b/.test(t) ? t.replace(/\b[A-Z]-\d{4}\b/, id) : `Order ${id}. ${t}`.slice(0, 500)));

  return (
    <div className="live">
      <form onSubmit={run} className="live-form">
        <label htmlFor="msg" className="live-label">
          The customer's message
        </label>
        <textarea id="msg" rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="chips" role="group" aria-label="Made-up orders">
          {orders.map((o) => (
            <button type="button" key={o.orderId} onClick={() => swapOrder(o.orderId)} title={`${o.item}, ${money(o.amountCents)}`}>
              {o.orderId}
            </button>
          ))}
          <button type="button" onClick={() => swapOrder('Z-9999')} title="An order the store doesn't have">
            Z-9999
          </button>
        </div>
        <button type="submit" className="primary" disabled={state === 'running' || !text.trim()}>
          {state === 'running' ? 'Running…' : 'Send to the live agent'}
        </button>
        <span className="small muted">
          {' '}
          Scripted model: it reads the order id from your text. Made-up store and payments.
        </span>
      </form>

      <Track steps={v.steps} receipts={receipts} />

      <div className="live-out" aria-live="polite">
        {state === 'idle' && <p className="muted">Pick an order or type your own message, then send it.</p>}
        {v.orderId === 'unknown' && <p>No order number like A-1045 in the message, so nothing to refund.</p>}
        {v.orderId && v.orderId !== 'unknown' && (
          <p>
            Order <code>{v.orderId}</code>
            {v.item ? `: ${v.item}` : ': not in the store'}.
            {v.refundedCents.length > 0 && <> Refunded {v.refundedCents.map(money).join(' and ')}.</>}
          </p>
        )}
        {v.already && (
          <p className="ok-text">
            Already refunded earlier ({money(v.already.amountCents)}, <code>{v.already.refundId}</code>), so{' '}
            <code>issue_refund</code> paid nothing.{' '}
            <span className="small muted">The deployed store remembers refunds while its function instance stays warm.</span>
          </p>
        )}
        {v.blocked && (
          <p className="warn">
            Mastra's tool input check stopped <code>issue_refund</code>: {v.blocked} Nothing was paid.
          </p>
        )}
        {v.replyText && (
          <blockquote className="reply">
            <span className="small muted">Reply the customer gets</span>
            {v.replyText}
          </blockquote>
        )}
        {state === 'done' && <p className="ok-text">Finished. Served by Mastra's VercelDeployer at {AGENT_URL.replace('https://', '')}.</p>}
        {state === 'error' && <p className="bad-text">The run did not finish: {error}.</p>}
      </div>

      <details className="curl">
        <summary>Same call with curl</summary>
        <pre className="logblock">{`curl -N -X POST ${AGENT_URL}/api/agents/refundAgent/stream \\
  -H 'content-type: application/json' \\
  -d '{"messages":[{"role":"user","content":"${START}"}]}'`}</pre>
      </details>
    </div>
  );
}
