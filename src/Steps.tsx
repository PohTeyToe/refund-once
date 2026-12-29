import type { CSSProperties } from 'react';
import { cells, columns, money, seconds, type Cell, type Run } from './model';
import { Asks, Bolt, OldSave, Restarts, Tells } from './icons';

const said = (run: Run, c: Cell): string => {
  switch (c.step) {
    case 'paid': return `${c.second ? 'Pays again' : 'Pays'}, ${money(run.owed)}`;
    case 'refused': case 'found': return 'Already paid, nothing sent';
    case 'crash': return 'Crash';
    case 'restored': return 'An old backup is restored';
    case 'up': return 'Restarts';
    case 'again': return 'The customer asks again';
    default: return c.second ? 'Tells the customer again' : 'Tells the customer';
  }
};
const short = (cents: number) => (cents % 100 ? money(cents) : `$${cents / 100}`);

function Mark({ run, cell }: { run: Run; cell: Cell }) {
  switch (cell.step) {
    case 'paid': return <b className={`coin ${cell.second ? 'twice' : ''}`}>{short(run.owed)}</b>;
    case 'refused': case 'found': return <b className="coin no">{short(run.owed)}</b>;
    case 'crash': return <i className="mark crash"><Bolt /></i>;
    case 'restored': return <i className="mark"><OldSave /></i>;
    case 'up': return <i className="mark"><Restarts /></i>;
    case 'again': return <i className="mark"><Asks /></i>;
    default: return <i className="mark"><Tells /></i>;
  }
}

/** One recorded run as a row of marks. `seen` of them are shown so far. */
export function Steps({ run, seen = Infinity, times = false }: { run: Run; seen?: number; times?: boolean }) {
  const all = cells(run), crash = all.findIndex((c) => c.step === 'crash'), up = all.findIndex((c) => c.step === 'up');
  return (
    <ol className="steps" style={{ '--n': all.length } as CSSProperties}>
      {all.map((c, i) => (
        <li key={i} className={`${i < seen ? 'on' : ''} ${i > crash && i <= up ? 'down' : ''}`} title={`${said(run, c)}, ${seconds(c.t)}`}>
          <span className="hide">{said(run, c)}</span>
          <Mark run={run} cell={c} />
          {times && <small aria-hidden="true">{columns(run.point)[i].name}<time>{seconds(c.t)}</time></small>}
        </li>
      ))}
    </ol>
  );
}
