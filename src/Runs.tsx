import { useEffect, useMemo, useRef, useState } from 'react';
import { ARM_NAMES, dollars, FRAMEWORKS, frameworkName, money, RUNS, seconds, situationName, SITUATIONS, tally, type Arm, type Run } from './model';
import { RunPanel } from './RunPanel';

const PAGE = 50;
const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);

/** What the address asks for, as in #/runs?framework=crewai&point=K2. */
const asked = (name: string) => new URLSearchParams(window.location.hash.split('?')[1]).get(name) ?? '';

export function Runs() {
  const [framework, setFramework] = useState(() => asked('framework')), [point, setPoint] = useState(() => asked('point')), [arm, setArm] = useState(() => asked('arm')), [end, setEnd] = useState(() => asked('end'));
  const [many, setMany] = useState(PAGE);
  const [open, setOpen] = useState<Run | null>(null);
  const found = useMemo(
    () => RUNS.filter((r) => (!framework || r.config === framework) && (!point || r.point === point) && (!arm || r.arm === arm) && (!end || (r.paid > r.owed) === (end === 'twice'))),
    [framework, point, arm, end],
  );
  useEffect(() => {
    const query = new URLSearchParams(Object.entries({ framework, point, arm, end }).filter(([, v]) => v)).toString();
    window.history.replaceState(null, '', `#/runs${query ? `?${query}` : ''}`);
  }, [framework, point, arm, end]);
  const t = tally(found), back = median(found.flatMap((r) => r.recovered ?? []));
  const side = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open && window.matchMedia('(max-width: 1040px)').matches) side.current?.scrollIntoView({ block: 'start' }); }, [open]);
  const set = (f: (v: string) => void) => (e: { target: { value: string } }) => { f(e.target.value); setMany(PAGE); setOpen(null); };

  return (
    <div className="runs">
      <h1>All runs</h1>
      <div className="filters">
        <label>Framework<select value={framework} onChange={set(setFramework)}><option value="">All</option>{FRAMEWORKS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        <label>What goes wrong<select value={point} onChange={set(setPoint)}><option value="">Anything</option>{SITUATIONS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="K0">Nothing goes wrong</option></select></label>
        <label>Protection<select value={arm} onChange={set(setArm)}><option value="">Any</option>{(Object.keys(ARM_NAMES) as Arm[]).map((a) => <option key={a} value={a}>{ARM_NAMES[a]}</option>)}</select></label>
        <label>Result<select value={end} onChange={set(setEnd)}><option value="">Any</option><option value="twice">Paid twice</option><option value="once">Paid once</option></select></label>
      </div>
      <dl className="figures" aria-live="polite">
        <div><dt>Runs</dt><dd>{t.runs.toLocaleString('en-US')}</dd></div>
        <div><dt>Paid twice</dt><dd className={t.twice ? 'bad' : ''}>{t.twice.toLocaleString('en-US')}</dd></div>
        <div><dt>Paid by mistake</dt><dd className={t.twice ? 'bad' : ''}>{dollars(t.paid - t.owed)}</dd></div>
        <div><dt>Usual time from crash to finished</dt><dd>{back === null ? 'No crash' : seconds(back)}</dd></div>
      </dl>
      <div className={`list ${open ? 'with' : ''}`}>
        <div className="scroll">
          <table>
            <thead><tr><th>Framework</th><th>What went wrong</th><th>Protection</th><th>Order</th><th className="num">Owed</th><th className="num">Paid</th><th className="num">After the crash</th></tr></thead>
            <tbody>
              {found.slice(0, many).map((r) => (
                <tr key={r.id} className={open?.id === r.id ? 'open' : ''} onClick={() => setOpen(r)}>
                  <td><button type="button" onClick={() => setOpen(r)}>{frameworkName(r.config)}</button></td>
                  <td>{situationName(r.point)}<small>{ARM_NAMES[r.arm]}</small></td><td>{ARM_NAMES[r.arm]}</td><td>{r.order}</td>
                  <td className="num">{money(r.owed)}</td><td className={`num ${r.paid > r.owed ? 'bad' : ''}`}>{money(r.paid)}</td>
                  <td className="num">{r.recovered === null ? 'No crash' : seconds(r.recovered)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {found.length === 0 && <p className="empty">No run matches all four. Set one of them back.</p>}
          {found.length > many && <button type="button" className="more" onClick={() => setMany((m) => m + PAGE)}>Show 50 more of {(found.length - many).toLocaleString('en-US')}</button>}
        </div>
        {open && (
          <div className="side" ref={side}><RunPanel
            run={open}
            head={<div className="panelhead"><h2>{situationName(open.point)}</h2><p>{frameworkName(open.config)}, {ARM_NAMES[open.arm].toLowerCase()}, order {open.order}</p></div>}
            foot={<button type="button" onClick={() => setOpen(null)}>Close</button>}
          /></div>
        )}
      </div>
    </div>
  );
}
