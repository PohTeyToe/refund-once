import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { columns, FRAMEWORKS, frameworkName, HARMLESS, pick, PROTECTIONS, situationName, SITUATIONS, tally, type Arm, type Point } from './model';
import { Asks, Bill, Bolt, OldSave, Replay, Restarts } from './icons';
import { Steps } from './Steps';

/** The scoreboard's columns: the four ways to pay twice, then every other crash in one. */
const WAYS: { points: Point[]; name: string; short: string; icon: ReactNode }[] = [
  { points: ['K2'], name: 'Crash right after paying', short: 'Crash after paying', icon: <Bolt /> },
  { points: ['KP'], name: 'Crash while paying', short: 'Crash while paying', icon: <Bill /> },
  { points: ['OLD'], name: 'Old backup restored', short: 'Old backup', icon: <OldSave /> },
  { points: ['DUP'], name: 'Customer asks twice', short: 'Asks twice', icon: <Asks /> },
  { points: HARMLESS, name: 'Crash at another moment', short: 'Other crash', icon: <Restarts /> },
];
const STEP = 480;
const n = (x: number) => x.toLocaleString('en-US');

const count = (arm: Arm, points: Point[]) => tally(points.flatMap((p) => pick('all', arm, p)));
/** What the address asks for, as in #/?point=OLD&framework=crewai. Back and reload keep the choice. */
const asked = () => {
  const q = new URLSearchParams(window.location.hash.split('?')[1]);
  return { point: SITUATIONS.find((s) => s.id === q.get('point'))?.id, framework: FRAMEWORKS.find((f) => f.id === q.get('framework'))?.id };
};
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Results() {
  const [first] = useState(asked);
  const [point, setPoint] = useState<Point>(first.point ?? 'K2');
  const [framework, setFramework] = useState(first.framework ?? 'langgraph');
  const [round, setRound] = useState(0);
  const heads = columns(point);
  // Kept with what it belongs to, so a new choice starts empty and not with the end of the last one.
  const now = `${point} ${framework} ${round}`;
  const [at, setAt] = useState({ now, seen: 0 });
  const seen = still() ? 99 : at.now === now ? at.seen : 0;

  // The marks appear one after the other, once for each choice.
  useEffect(() => {
    if (still()) return;
    let shown = 0;
    const timer = window.setInterval(() => { shown += 1; setAt({ now, seen: shown }); if (shown > heads.length) window.clearInterval(timer); }, STEP);
    return () => window.clearInterval(timer);
  }, [now]);

  const choose = (p: Point, f: string) => {
    setPoint(p); setFramework(f); setRound((r) => r + 1);
    window.history.replaceState(null, '', `#/?point=${p}&framework=${f}`);
  };
  const best = tally(pick('all', 'order'));

  return (
    <div className="results">
      <h1>Will your AI agent refund a customer twice?</h1>
      <p className="answer">Not with <a href="#/fix">one ID per order</a>: {n(best.twice)} of {n(best.runs)} test runs paid twice.</p>

      <table className="board">
        <thead>
          <tr>
            <td />
            {WAYS.map((w) => (
              <th key={w.name} scope="col">
                <button type="button" aria-pressed={w.points.includes(point)} aria-label={w.name} onClick={() => choose(w.points[0], framework)}>
                  {w.icon}<span className="long">{w.name}</span><span className="short">{w.short}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PROTECTIONS.map((p) => (
            <tr key={p.id}>
              <th scope="row">{p.name}</th>
              {WAYS.map((w) => {
                const twice = count(p.id, w.points).twice > 0;
                return <td key={w.name} className={w.points.includes(point) ? 'here' : ''} onClick={() => choose(w.points[0], framework)}><span className={twice ? 'twice' : 'once'}><span className="long">{twice ? 'Paid twice' : 'Paid once'}</span><span className="short">{twice ? 'Twice' : 'Once'}</span></span></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <section className="lanes" aria-label={situationName(point)}>
        <header>
          <h2 aria-live="polite">{situationName(point)}</h2>
          {!still() && <button type="button" className="play" onClick={() => setRound((r) => r + 1)}><Replay />Replay</button>}
          <label>Recorded on <select value={framework} onChange={(e) => choose(point, e.target.value)}>{FRAMEWORKS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          <div className="heads" aria-hidden="true">
            <div className="cols" style={{ '--n': heads.length } as CSSProperties}>{heads.map((c, i) => <span key={i}>{c.name}</span>)}</div>
          </div>
        </header>
        {PROTECTIONS.map((p) => {
          const run = pick(framework, p.id, point)[0], t = count(p.id, [point]);
          const times = run ? heads.slice(0, seen).filter((c) => c.step === 'paid' || (c.step === 'pays again?' && run.paid > run.owed)).length : 0;
          const over = seen > heads.length;
          return (
            <div key={p.id} className={`lane ${over && run ? (run.paid > run.owed ? 'twice' : 'once') : ''}`}>
              <h3>{p.name}</h3>
              {run ? <Steps run={run} seen={seen} /> : <p className="cannot">Not tested on {frameworkName(framework)}</p>}
              <p className="end">
                {run && <><strong>${(times * run.owed) / 100}</strong>
                <a href={`#/runs?point=${point}&arm=${p.id}`} aria-label={`Paid ${t.twice ? 'twice' : 'once'} in all ${t.runs} runs. Open them`}><span className="long">{t.twice ? 'Twice' : 'Once'} in all {t.runs} runs</span><span className="short">All {t.runs} runs</span></a></>}
              </p>
            </div>
          );
        })}
      </section>
      <p className="small">Made-up shop, scripted AI, real crashes. <a href="#/method">How it was tested</a></p>
    </div>
  );
}
