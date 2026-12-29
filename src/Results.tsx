import { Fragment, useEffect, useRef, useState } from 'react';
import { ARM_NAMES, dollars, FRAMEWORKS, frameworkName, pick, PROTECTIONS, situationName, SITUATIONS, tally, verdict, type Arm, type Point } from './model';
import { RunPanel } from './RunPanel';

type Spot = { point: Point; arm: Arm };
/** What plays by itself until somebody touches the page. */
const EXAMPLES: Spot[] = [{ point: 'K2', arm: 'unguarded' }, { point: 'K2', arm: 'key' }, { point: 'DUP', arm: 'key' }, { point: 'DUP', arm: 'order' }];
const EACH = 7000;

function useNarrow() {
  const query = '(max-width: 1040px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query), on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

export function Results() {
  const [framework, setFramework] = useState('all');
  const [spot, setSpot] = useState<Spot>(EXAMPLES[0]);
  const [inRuns, setInRuns] = useState('langgraph');
  const [n, setN] = useState(0);
  const narrow = useNarrow();
  // Not on a phone: there the panel opens under its row, and moving it would push the page around.
  const [playing, setPlaying] = useState(() => !narrow && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const step = useRef(0);

  useEffect(() => {
    if (!playing || narrow) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      step.current = (step.current + 1) % EXAMPLES.length;
      setSpot(EXAMPLES[step.current]);
      setN(0);
    }, EACH);
    return () => window.clearInterval(timer);
  }, [playing, narrow]);

  const choose = (next: Spot) => { setPlaying(false); setSpot(next); setN(0); };
  const frame = (id: string) => { setPlaying(false); setFramework(id); if (id !== 'all') setInRuns(id); setN(0); };

  // CrewAI doesn't give a tool the request's ID, so there is no run to show for that key.
  const able = FRAMEWORKS.filter((f) => pick(f.id, spot.arm, spot.point).length);
  const shownIn = able.some((f) => f.id === inRuns) ? inRuns : framework === 'all' ? able[0].id : null;
  const runs = shownIn ? pick(shownIn, spot.arm, spot.point) : [];
  const run = runs[Math.min(n, runs.length - 1)];
  const turn = (by: number) => { setPlaying(false); setN((i) => (Math.min(i, runs.length - 1) + by + runs.length) % runs.length); };

  const panel = run ? (
    <RunPanel
      run={run}
      head={
        <div className="panelhead">
          <h2>{situationName(spot.point)}</h2>
          <p>{ARM_NAMES[spot.arm]}, order {run.order}</p>
          <div className="which">
            {framework === 'all'
              ? <select aria-label="Framework of this run" value={shownIn!} onChange={(e) => { setPlaying(false); setInRuns(e.target.value); setN(0); }}>{able.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
              : <strong>{frameworkName(shownIn!)}</strong>}
            <span>
              <button type="button" aria-label="Previous run" onClick={() => turn(-1)}>‹</button>
              Run {Math.min(n, runs.length - 1) + 1} of {runs.length}
              <button type="button" aria-label="Next run" onClick={() => turn(1)}>›</button>
            </span>
          </div>
        </div>
      }
      foot={<><a href={`#/runs?framework=${shownIn}&point=${spot.point}&arm=${spot.arm}`}>See all {runs.length}</a>{!narrow && <button type="button" onClick={() => setPlaying((p) => !p)}>{playing ? 'Stop the examples' : 'Play the examples'}</button>}</>}
    />
  ) : (
    <section className="panel"><div className="panelhead"><h2>{situationName(spot.point)}</h2><p>{ARM_NAMES[spot.arm]}</p></div>
      <p className="untested">Not tested. {frameworkName(framework)} doesn’t give its tools the ID of the AI’s request, so this key can’t be made there.</p></section>
  );

  return (
    <div className="results">
      <div className="ask">
        <h1>Will your AI agent refund a customer twice?</h1>
        <p>{verdict(framework)}</p>
      </div>
      <div className="frameworks" role="group" aria-label="Framework">
        {[{ id: 'all', name: 'All seven' }, ...FRAMEWORKS].map((f) => <button key={f.id} type="button" aria-pressed={framework === f.id} onClick={() => frame(f.id)}>{f.name}</button>)}
      </div>
      <div className="board">
        <table>
          <thead>
            <tr>
              <th scope="col" className="corner">What goes wrong</th>
              {PROTECTIONS.map((p) => {
                const t = tally(pick(framework, p.id));
                return (
                  <th key={p.id} scope="col">
                    <span className="name">{p.name}</span>
                    <span className="what">{p.what}</span>
                    <span className={`lost ${t.paid > t.owed ? 'some' : ''}`}>{t.runs ? <><strong>{dollars(t.paid - t.owed)}</strong> paid by mistake</> : 'Can’t be made here'}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {SITUATIONS.map((s) => (
              <Fragment key={s.id}>
                <tr>
                  <th scope="row">{s.name}</th>
                  {PROTECTIONS.map((p) => {
                    const t = tally(pick(framework, p.id, s.id)), here = spot.point === s.id && spot.arm === p.id;
                    return (
                      <td key={p.id}>
                        <button type="button" className={!t.runs ? 'none' : t.twice ? 'twice' : 'once'} aria-pressed={here} onClick={() => choose({ point: s.id, arm: p.id })}>
                          <b>{t.runs ? <><i className="long">Paid </i>{t.twice ? 'twice' : 'once'}</> : 'Not tested'}</b>{t.runs > 0 && <span>{t.twice || t.runs}<i className="long"> of {t.runs}</i></span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
                {narrow && spot.point === s.id && <tr className="inline"><td colSpan={4}>{panel}</td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
        {!narrow && panel}
      </div>
      <p className="small">Made-up shop and money, and a scripted AI that always asks for the refund again. The crashes, payments and times are real recordings. <a href="#/method">How it was tested</a></p>
    </div>
  );
}
