import { useEffect, useState, type CSSProperties } from 'react';
import { columns, COMPARED_RUNS, dollars, FRAMEWORKS, HARMLESS, pick, PROTECTIONS, situationName, SITUATIONS, tally, type Arm, type Point } from './model';
import { Bank, Replay } from './icons';
import { Logo } from './logos';
import { Money } from './Money';
import { Steps } from './Steps';

/** The scoreboard's columns: the four ways to pay twice, then every other crash in one. */
const WAYS: { points: Point[]; name: string }[] = [
  ...(['K2', 'KP', 'OLD', 'DUP'] as Point[]).map((p) => ({ points: [p], name: situationName(p) })),
  { points: HARMLESS, name: 'Other crashes' },
];
/** Every framework ended the same way (tests/model.test.ts), so the recordings of one stand for all. */
const SHOWN = 'langgraph';
const STEP = 480;
const n = (x: number) => x.toLocaleString('en-US');

const count = (arm: Arm, points: Point[]) => tally(points.flatMap((p) => pick('all', arm, p)));
const BEST = tally(COMPARED_RUNS('order'));
const BOARD = PROTECTIONS.map((p) => ({ ...p, twice: WAYS.map((w) => count(p.id, w.points).twice > 0) }));
/** What the address asks for, as in #/?point=OLD. Back and reload keep the choice. */
const asked = () => SITUATIONS.find((s) => s.id === new URLSearchParams(window.location.hash.split('?')[1]).get('point'))?.id;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Results() {
  const [point, setPoint] = useState<Point>(() => asked() ?? 'K2');
  const [round, setRound] = useState(0);
  const heads = columns(point);
  // Kept with what it belongs to, so a new choice starts empty and not with the end of the last one.
  const now = `${point} ${round}`;
  const [at, setAt] = useState({ now, seen: 0 });
  const seen = still() ? 99 : at.now === now ? at.seen : 0;

  // The marks appear one after the other, once for each choice.
  useEffect(() => {
    if (still()) return;
    let shown = 0;
    const timer = window.setInterval(() => { shown += 1; setAt({ now, seen: shown }); if (shown > heads.length) window.clearInterval(timer); }, STEP);
    return () => window.clearInterval(timer);
  }, [now]);

  const choose = (w: (typeof WAYS)[number]) => {
    setPoint(w.points[0]); setRound((r) => r + 1);
    window.history.replaceState(null, '', `#/?point=${w.points[0]}`);
  };
  const here = (w: (typeof WAYS)[number]) => w.points.includes(point);

  return (
    <div className="results">
      <h1>Will your AI agent refund a customer twice?</h1>
      <p className="answer">Not if <a href="#/fix">each order gets one refund ID</a>: {n(BEST.twice)} of {n(BEST.runs)} test refunds were paid twice.</p>

      <div className="panel">
      <Money />
      {/* The roles are written out because phones lay the table out on its side, which makes browsers forget them. */}
      <table className="board" role="table" aria-label="What each protection stops">
        <thead role="rowgroup">
          <tr role="row">
            <td role="cell" className="hint">Pick one to replay it</td>
            {WAYS.map((w) => <th key={w.name} role="columnheader" scope="col" className={here(w) ? 'here' : ''}><button type="button" aria-pressed={here(w)} onClick={() => choose(w)}>{w.name}</button></th>)}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {BOARD.map((p) => (
            <tr key={p.id} role="row">
              <th role="rowheader" scope="row">{p.name}</th>
              {WAYS.map((w, i) => <td key={w.name} role="cell" className={here(w) ? 'here' : ''} onClick={() => choose(w)}><span className={p.twice[i] ? 'twice' : 'once'}><span className="long">Paid </span>{p.twice[i] ? 'twice' : 'once'}{p.id === 'key' && w.points[0] === 'K2' && '*'}</span></td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="but">* With instant answers it also paid twice, on LangGraph and the Vercel AI SDK. <a href="#/method">Details</a></p>
      </div>

      <section className="lanes" aria-label={situationName(point)}>
        <header>
          <h2 aria-live="polite">{situationName(point)}</h2>
          <span className="of">A {dollars(pick(SHOWN, 'order', point)[0].owed)} refund</span>
          {!still() && <button type="button" className="play" onClick={() => setRound((r) => r + 1)}><Replay />Replay</button>}
          <div className="heads" aria-hidden="true">
            <div className="cols" style={{ '--n': heads.length } as CSSProperties}>{heads.map((c, i) => <span key={i}>{c.name}</span>)}</div>
            <span>The customer’s bank</span>
          </div>
        </header>
        {PROTECTIONS.map((p) => {
          const run = pick(SHOWN, p.id, point)[0], t = count(p.id, [point]), end = t.twice ? 'twice' : 'once';
          const times = heads.slice(0, seen).filter((c) => c.step === 'paid' || (c.step === 'pays again?' && run.paid > run.owed)).length;
          return (
            <div key={p.id} className={`lane ${seen > heads.length ? end : ''}`}>
              <h3>{p.name}</h3>
              <Steps run={run} seen={seen} />
              <ul className="bank" aria-label="The customer’s bank">
                {Array.from({ length: times }, (_, i) => <li key={i} className={i ? 'twice' : ''}><Bank /><span>Refund<span className="long"> received</span></span><b>+{dollars(run.owed)}</b></li>)}
              </ul>
              <p className="end">
                <strong>{dollars(times * run.owed)}</strong>
                <a href={`#/runs?point=${point}&arm=${p.id}`}>See all {t.runs} runs</a>
              </p>
            </div>
          );
        })}
      </section>
      <p className="tested"><span>Tested on</span>{FRAMEWORKS.map((f) => <a key={f.id} href={`#/runs?framework=${f.id}`}><Logo of={f.id} />{f.name}</a>)}</p>
      <p className="small">Made-up shop, scripted AI, real crashes. <a href="#/method">How it was tested</a></p>
    </div>
  );
}
