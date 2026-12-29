import { COMPARED_RUNS, dollars, money, PROTECTIONS, tally } from './model';

const ROWS = PROTECTIONS.map((p) => { const t = tally(COMPARED_RUNS(p.id)); return { ...p, runs: t.runs, extra: t.paid - t.owed }; });
const MOST = Math.max(...ROWS.map((r) => r.extra));
const sizes = COMPARED_RUNS('order').map((r) => r.owed);

/** Money sent on top of what was owed, for each protection over the same test refunds. */
export function Money() {
  return (
    <figure className="money">
      <figcaption><strong>Money sent twice</strong><span>in {ROWS[0].runs} test refunds of {dollars(Math.min(...sizes))} to {dollars(Math.max(...sizes))}</span></figcaption>
      <ul>
        {ROWS.map((r) => (
          <li key={r.id} title={money(r.extra)}>
            <span>{r.name}</span>
            <i aria-hidden="true"><i style={{ width: `${(r.extra / MOST) * 100}%` }} /></i>
            <b className={r.extra ? 'some' : ''}>{dollars(r.extra)}</b>
          </li>
        ))}
      </ul>
    </figure>
  );
}
