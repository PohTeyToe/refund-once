import { dollars, extra, PROTECTIONS, type Point } from './model';

const W = 1000, H = 100;
type Way = { points: Point[]; name: string };

/** Money sent on top of what was owed, run after run, with a band for each column of the scoreboard under it. */
export function MoneyChart({ ways, at, choose }: { ways: Way[]; at: number; choose: (w: Way) => void }) {
  const lines = PROTECTIONS.map((p) => ({ ...p, bands: extra(p.id, ways.map((w) => w.points)) })).map((l) => ({ ...l, total: l.bands.at(-1)!.at(-1)! }));
  const most = Math.max(...lines.map((l) => l.total)), top = most * 1.32;
  const y = (cents: number) => H - (cents / top) * H;
  const path = (bands: number[][]) => `M0 ${H}` + bands.map((b, i) => b.map((v, k) => `L${(((i + (k + 1) / b.length) / bands.length) * W).toFixed(1)} ${y(v).toFixed(2)}`).join('')).join('');
  return (
    <figure className="money" aria-label={`Money sent twice: ${lines.map((l) => `${l.name} ${dollars(l.total)}`).join(', ')}`}>
      <figcaption><strong>Money sent twice</strong><span>{lines[0].bands.flat().length} runs each</span></figcaption>
      <div className="plot" aria-hidden="true">
        {ways.map((w, i) => <div key={w.name} className={i === at ? 'here' : ''} onClick={() => choose(w)} />)}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          {lines.map((l) => <path key={l.id} className={`area ${l.id}`} d={`${path(l.bands)}L${W} ${H}Z`} />)}
          {lines.map((l) => <path key={l.id} className={`line ${l.id}`} d={path(l.bands)} />)}
        </svg>
        {lines.map((l) => <b key={l.id} className={l.id} style={{ top: `${y(l.total)}%` }}>{dollars(l.total)}</b>)}
      </div>
      <div className="bars" aria-hidden="true">
        {lines.map((l) => <p key={l.id} className={l.id}><span>{l.name}</span><b>{dollars(l.total)}</b><i><i style={{ width: `${(l.total / most) * 100}%` }} /></i></p>)}
      </div>
    </figure>
  );
}
