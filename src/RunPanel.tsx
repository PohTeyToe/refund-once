import { useEffect, useState, type ReactNode } from 'react';
import { money, seconds, why, type Run, type Step } from './model';

const text = (run: Run, step: Step, nth: number): string => {
  const first = nth === 0;
  switch (step) {
    case 'paid': return first ? `Pays ${money(run.owed)}` : `Pays ${money(run.owed)} again`;
    case 'refused': return 'Sends the same ID. Not paid again';
    case 'crash': return 'The agent crashes';
    case 'restored': return 'An old save is put back';
    case 'up': return 'The agent is started again';
    case 'found': return 'Finds the earlier refund. Not paid again';
    case 'reply': return first ? 'Tells the customer it’s on its way' : 'Tells the customer again';
    case 'again': return 'The customer asks a second time';
    case 'done': return 'Finished';
  }
};
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One recorded run: what was owed and paid, when, and why. It plays once from the start whenever the run changes. */
export function RunPanel({ run, head, foot }: { run: Run; head?: ReactNode; foot?: ReactNode }) {
  const end = run.steps[run.steps.length - 1].t;
  const steps = [{ t: 0, step: null as Step | null }, ...run.steps];
  const [seen, setSeen] = useState(steps.length);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (still()) { setSeen(steps.length); return; }
    setSeen(1);
    const timer = window.setInterval(() => setSeen((s) => { if (s >= steps.length) window.clearInterval(timer); return Math.min(s + 1, steps.length); }), 420);
    return () => window.clearInterval(timer);
  }, [run.id, round]);

  const shown = steps.slice(0, seen), now = shown[shown.length - 1].t;
  const paid = shown.filter((s) => s.step === 'paid').length, wrong = run.paid > run.owed;
  const x = (t: number) => `${(t / end) * 100}%`;
  const crash = run.steps.find((s) => s.step === 'crash')?.t, up = run.steps.find((s) => s.step === 'up' && s.t > (crash ?? 0))?.t;
  const count = new Map<Step, number>();

  return (
    <section className="panel" aria-label={`Run ${run.n}: ${money(run.owed)} owed, ${money(run.paid)} paid`}>
      {head}
      <dl className="sums">
        <div><dt>Owed</dt><dd>{money(run.owed)}</dd><i style={{ width: '50%' }} /></div>
        <div className={paid > 1 ? 'over' : ''}><dt>Paid</dt><dd>{money(paid * run.owed)}</dd><i style={{ width: `${Math.min(paid, 1) * 50}%` }} /><i className="extra" style={{ width: paid > 1 ? '50%' : 0 }} /></div>
      </dl>

      <div className="trace" aria-hidden="true">
        <div className="lane"><span>Agent</span><div>
          <b style={{ left: 0, width: x(crash === undefined ? now : Math.min(now, crash)) }} />
          {crash !== undefined && now >= crash && <b className="down" style={{ left: x(crash), width: `calc(${x(Math.min(now, up ?? end))} - ${x(crash)})` }} />}
          {up !== undefined && now > up && <b style={{ left: x(up), width: `calc(${x(now)} - ${x(up)})` }} />}
        </div></div>
        <div className="lane"><span>Money</span><div>
          {shown.filter((s) => s.step === 'paid').map((s, i) => <em key={i} className={`${i ? 'twice' : ''} ${s.t > end * 0.8 ? 'end' : ''}`} style={{ left: x(s.t) }}>{money(run.owed)}</em>)}
        </div></div>
        <div className="axis"><span /><div><small>0 s</small><small>{seconds(end)}</small></div></div>
      </div>

      <ol className="log">
        {steps.map(({ t, step }, i) => {
          const nth = step ? count.get(step) ?? 0 : 0;
          if (step) count.set(step, nth + 1);
          const kind = step === 'crash' ? 'crash' : step === 'paid' && nth ? 'twice' : step === 'paid' ? 'paid' : '';
          return <li key={i} className={`${kind} ${i < seen ? 'on' : ''}`}><time>{seconds(t)}</time>{step ? text(run, step, nth) : `The customer asks for ${money(run.owed)} back`}</li>;
        })}
      </ol>
      <p className={`why ${wrong ? 'wrong' : ''}`}>{why(run.point, run.arm)}</p>
      <div className="panelfoot"><button type="button" onClick={() => setRound((r) => r + 1)}>Replay</button>{foot}</div>
    </section>
  );
}
