import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { columns, FRAMEWORKS, frameworkName, pick, PROTECTIONS, situationName, SITUATIONS, tally, type Arm, type Point } from './model';
import { Asks, Bill, Bolt, OldSave, Pause, Play, Saves, Tells } from './icons';
import { Steps } from './Steps';

/** The agent's job from left to right, with the moments where it was crashed. KM ends like K1 and is only in All runs. */
const JOB: ({ node: ReactNode; name: string; short: string } | { crash: Point })[] = [
  { node: <Asks />, name: 'Customer asks', short: 'Asks' }, { crash: 'K1' }, { crash: 'KP' },
  { node: <Bill />, name: 'Money sent', short: 'Paid' }, { crash: 'K2' }, { node: <Saves />, name: 'Refund saved', short: 'Saved' }, { crash: 'K3' },
  { node: <Tells />, name: 'Customer told', short: 'Told' }, { crash: 'KR' },
];
const OTHERS: { point: Point; icon: ReactNode }[] = [{ point: 'OLD', icon: <OldSave /> }, { point: 'DUP', icon: <Asks /> }];
/** What plays by itself until somebody picks a moment. */
const EXAMPLES: Point[] = ['K2', 'OLD', 'K1', 'DUP'];
const STEP = 560, REST = 4200;

const pays = (point: Point, arm: Arm) => tally(pick('all', arm, point)).twice > 0;
/** What the address asks for, as in #/?point=OLD&framework=crewai. Back and reload keep the choice. */
const asked = () => {
  const q = new URLSearchParams(window.location.hash.split('?')[1]);
  return { point: SITUATIONS.find((s) => s.id === q.get('point'))?.id, framework: FRAMEWORKS.find((f) => f.id === q.get('framework'))?.id };
};
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Every recorded run of one lane: a row for each framework that has it, a dot for each run. */
function Dots({ arm, point, framework }: { arm: Arm; point: Point; framework: string }) {
  const t = tally(pick('all', arm, point)), rows = FRAMEWORKS.map((f) => ({ id: f.id, runs: pick(f.id, arm, point) })).filter((f) => f.runs.length);
  return (
    <a className="dots" href={`#/runs?point=${point}&arm=${arm}`} title={`${t.twice} of ${t.runs} runs paid twice. Open them`} aria-label={`${t.twice} of ${t.runs} runs paid twice. Open them`}>
      <svg viewBox={`0 0 200 ${rows.length * 10}`} aria-hidden="true">
        {rows.map((f, y) => (
          <g key={f.id} opacity={f.id === framework ? 1 : 0.42}>
            {f.runs.map((r, x) => <circle key={r.id} cx={5 + x * 10} cy={5 + y * 10} r={3.6} className={r.paid > r.owed ? 'twice' : 'once'} />)}
          </g>
        ))}
      </svg>
    </a>
  );
}

export function Results() {
  const [first] = useState(asked);
  const [point, setPoint] = useState<Point>(first.point ?? 'K2');
  const [framework, setFramework] = useState(first.framework ?? 'langgraph');
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(() => !still() && !first.point && !first.framework);
  const heads = columns(point);
  // Kept with what it belongs to, so a new choice starts empty and not with the end of the last one.
  const now = `${point} ${framework} ${round}`;
  const [at, setAt] = useState({ now, seen: 0 });
  const seen = still() ? 99 : at.now === now ? at.seen : 0;

  // The marks appear one after the other. After a rest the next example follows, until somebody picks one.
  useEffect(() => {
    if (still()) return;
    let shown = 0;
    const timer = window.setInterval(() => { shown += 1; setAt({ now, seen: shown }); if (shown > heads.length) window.clearInterval(timer); }, STEP);
    return () => window.clearInterval(timer);
  }, [now]);
  const next = () => setPoint((p) => EXAMPLES[(EXAMPLES.indexOf(p) + 1) % EXAMPLES.length]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => { if (!document.hidden) next(); }, STEP * 6 + REST);
    return () => window.clearInterval(timer);
  }, [playing]);

  const pickOne = (p: Point, f: string) => {
    setPlaying(false); setPoint(p); setFramework(f); setRound((r) => r + 1);
    window.history.replaceState(null, '', `#/?point=${p}&framework=${f}`);
  };
  const play = () => { if (!playing) next(); setPlaying(!playing); };
  const all = PROTECTIONS.reduce((n, p) => n + pick('all', p.id, point).length, 0);

  return (
    <div className="results">
      <h1>Will your AI agent refund a customer twice?</h1>

      <section className="pickers" aria-label="What goes wrong">
        <p className="hint"><Bolt />Crash it anywhere</p>
        <div className="job">
          {JOB.map((x) => 'crash' in x
            ? <button key={x.crash} type="button" className={`bolt ${pays(x.crash, 'unguarded') ? 'bad' : ''}`} aria-pressed={point === x.crash} aria-label={situationName(x.crash)} data-tip={situationName(x.crash)} onClick={() => pickOne(x.crash, framework)}><Bolt /></button>
            : <div key={x.name} className="node">{x.node}<span className="long">{x.name}</span><span className="short">{x.short}</span></div>)}
        </div>
        <div className="others">
          {OTHERS.map((o) => <button key={o.point} type="button" aria-pressed={point === o.point} onClick={() => pickOne(o.point, framework)}>{o.icon}{situationName(o.point)}</button>)}
        </div>
      </section>

      <section className="lanes" aria-label={situationName(point)}>
        <header>
          <h2 aria-live={playing ? 'off' : 'polite'}>{situationName(point)}</h2>
          {!still() && <button type="button" className="play" aria-label={playing ? 'Stop the examples' : 'Play the examples'} onClick={play}>{playing ? <Pause /> : <Play />}</button>}
          <div className="heads" aria-hidden="true">
            <div className="cols" style={{ '--n': heads.length } as CSSProperties}>{heads.map((c, i) => <span key={i}>{c.name}</span>)}</div>
            <span>20 runs per framework</span>
          </div>
        </header>
        {PROTECTIONS.map((p) => {
          const run = pick(framework, p.id, point)[0];
          const times = run ? heads.slice(0, seen).filter((c, i) => c.step === 'paid' || (c.step === 'pays again?' && run.paid > run.owed && i < seen)).length : 0;
          const over = seen > heads.length;
          return (
            <div key={p.id} className={`lane ${over && run ? (run.paid > run.owed ? 'twice' : 'once') : ''}`}>
              <h3>{p.name}{p.id === 'order' && <a href="#/fix">See the fix</a>}</h3>
              {run ? <Steps run={run} seen={seen} /> : <p className="cannot">Not tested on {frameworkName(framework)}</p>}
              <p className="end">{run && <><strong>${(times * run.owed) / 100}</strong><span>{run.paid > run.owed ? 'Paid twice' : 'Paid once'}</span></>}</p>
              <Dots arm={p.id} point={point} framework={framework} />
            </div>
          );
        })}
        <p className="same">The same in all {all} runs, on every framework</p>
        <div className="frameworks" role="group" aria-label="Framework">
          {FRAMEWORKS.map((f) => <button key={f.id} type="button" aria-pressed={framework === f.id} onClick={() => pickOne(point, f.id)}>{f.name}</button>)}
        </div>
      </section>
      <p className="small">Made-up shop, scripted AI, real crashes. <a href="#/method">How it was tested</a></p>
    </div>
  );
}
