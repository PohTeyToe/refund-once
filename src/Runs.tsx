import { Fragment, useEffect, useMemo, useState } from 'react';
import { ARM_NAMES, dollars, FRAMEWORKS, frameworkName, money, RUNS, situationName, SITUATIONS, tally, why, type Arm } from './model';
import { Logo } from './logos';
import { Steps } from './Steps';

const PAGE = 40;

/** What the address asks for, as in #/runs?framework=crewai&point=K2. */
const asked = (name: string, known: string[]) => known.find((k) => k === new URLSearchParams(window.location.hash.split('?')[1]).get(name)) ?? '';

export function Runs() {
  const [framework, setFramework] = useState(() => asked('framework', FRAMEWORKS.map((f) => f.id))), [point, setPoint] = useState(() => asked('point', [...SITUATIONS.map((s) => s.id), 'K0'])), [arm, setArm] = useState(() => asked('arm', Object.keys(ARM_NAMES))), [end, setEnd] = useState(() => asked('end', ['once', 'twice']));
  const [many, setMany] = useState(PAGE);
  const [open, setOpen] = useState<number | null>(null);
  const found = useMemo(
    () => RUNS.filter((r) => (!framework || r.config === framework) && (!point || r.point === point) && (!arm || r.arm === arm) && (!end || (r.paid > r.owed) === (end === 'twice'))),
    [framework, point, arm, end],
  );
  useEffect(() => {
    const query = new URLSearchParams(Object.entries({ framework, point, arm, end }).filter(([, v]) => v)).toString();
    window.history.replaceState(null, '', `#/runs${query ? `?${query}` : ''}`);
  }, [framework, point, arm, end]);
  const t = tally(found), share = t.runs ? (t.twice / t.runs) * 100 : 0;
  const set = (f: (v: string) => void) => (e: { target: { value: string } }) => { f(e.target.value); setMany(PAGE); setOpen(null); };

  return (
    <div className="runs">
      <h1>All runs</h1>
      <div className="filters">
        <select aria-label="Framework" value={framework} onChange={set(setFramework)}><option value="">All frameworks</option>{FRAMEWORKS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
        <select aria-label="What goes wrong" value={point} onChange={set(setPoint)}><option value="">Anything goes wrong</option>{SITUATIONS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="K0">Nothing goes wrong</option></select>
        <select aria-label="Protection" value={arm} onChange={set(setArm)}><option value="">Any protection</option>{(Object.keys(ARM_NAMES) as Arm[]).map((a) => <option key={a} value={a}>{ARM_NAMES[a]}</option>)}</select>
        <select aria-label="Result" value={end} onChange={set(setEnd)}><option value="">Paid once or twice</option><option value="twice">Paid twice</option><option value="once">Paid once</option></select>
      </div>
      <div className="share" aria-live="polite">
        <div aria-hidden="true"><i style={{ width: `${share}%` }} /></div>
        <p><strong className={t.twice ? 'bad' : ''}>{t.twice.toLocaleString('en-US')}</strong> of {t.runs.toLocaleString('en-US')} paid twice</p>
        <p><strong className={t.twice ? 'bad' : ''}>{dollars(t.paid - t.owed)}</strong> too much</p>
      </div>
      <div className="sheet">
        <table>
          <thead className="hide"><tr><th>Framework</th><th>What went wrong</th><th>Steps</th><th>Paid</th></tr></thead>
          <tbody>
            {found.slice(0, many).map((r) => (
              <Fragment key={r.id}>
                <tr className={open === r.id ? 'open' : ''} onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <th scope="row"><button type="button" aria-expanded={open === r.id}><Logo of={r.config} />{frameworkName(r.config)}</button><small>{ARM_NAMES[r.arm]}</small></th>
                  <td className="what">{situationName(r.point)}<small>{ARM_NAMES[r.arm]}</small></td>
                  <td className="track"><Steps run={r} /></td>
                  <td className={`num ${r.paid > r.owed ? 'bad' : ''}`}>{money(r.paid)}</td>
                </tr>
                {open === r.id && <tr className="more-of"><td colSpan={4}><Steps run={r} times /><p>{why(r.point, r.arm)}</p></td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
        {found.length === 0 && <p className="empty">No run matches. Set one of them back.</p>}
        {found.length > many && <button type="button" className="more" onClick={() => setMany((m) => m * 3)}>Show more</button>}
      </div>
    </div>
  );
}
