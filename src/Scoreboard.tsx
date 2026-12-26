import { useState } from 'react';
import { byRelease, cell, COLS, fmtSec, POINTS, RELEASES, results, type Cell, type Release } from './data';

// One dot per run, in run order. Color is the refund count from the payment service log;
// hollow means the agent never saved its final message.
function Dots({ c }: { c: Cell }) {
  return (
    <div className="dots" role="img" aria-label={dotLabel(c)}>
      {c.refunds.map((n, i) => (
        <span key={i} className={`dot d${Math.min(n, 2)}${c.finishedRuns[i] ? '' : ' hollow'}`} />
      ))}
    </div>
  );
}

function dotLabel(c: Cell) {
  const zero = c.refunds.filter((n) => n === 0).length;
  const one = c.refunds.filter((n) => n === 1).length;
  const two = c.refunds.filter((n) => n >= 2).length;
  return `${c.runs} runs: ${one} refunded once, ${two} refunded twice or more, ${zero} not refunded; ${c.finished} finished`;
}

function CellView({ c }: { c: Cell }) {
  const allRight = c.right === c.runs;
  const finishedClass = c.finished < c.runs ? 'red' : '';
  return (
    <>
      <div className="cell-top">
        <span>
          <span className={`big ${finishedClass}`}>{c.finished}</span>
          <span className="small"> /{c.runs} finished</span>
        </span>
        <span>
          <span className={`big ${allRight ? 'green' : c.right === 0 ? 'red' : ''}`}>{c.right}</span>
          <span className="small"> right</span>
        </span>
      </div>
      <Dots c={c} />
      <div className="cell-meta">
        {c.paidTwice > 0 && (
          <>
            <span className="red">Paid twice in {c.paidTwice}</span>.{' '}
          </>
        )}
        {c.refundedNotTold > 0 && (
          <>
            <span className="red">Paid, customer never told: {c.refundedNotTold}</span>.{' '}
          </>
        )}
        {c.recoveryMedianSec != null ? (
          <>
            Recovery {fmtSec(c.recoveryMedianSec)} median, {fmtSec(c.recoveryMaxSec)} slowest.
          </>
        ) : c.finished === 0 ? (
          <>No recovery within {results.meta.deadlineSec} s.</>
        ) : null}
      </div>
    </>
  );
}

export function Scoreboard() {
  const [release, setRelease] = useState<Release>('1.89.0');
  const { results: shown, date } = byRelease[release];
  const points = POINTS.filter((p) => shown.cells.some((c) => c.point === p.id));
  const base = shown.cells.filter((c) => c.point === 'K0');
  const sum = (cs: Cell[], k: 'runs' | 'right') => cs.reduce((n, c) => n + c[k], 0);
  const dots = sum(shown.cells, 'runs') - sum(base, 'runs');
  return (
    <>
      <div className="switch" role="group" aria-label="Mastra release">
        {RELEASES.map((r) => (
          <button key={r} aria-pressed={release === r} onClick={() => setRelease(r)}>
            {r}, {byRelease[r].date}
          </button>
        ))}
      </div>
      <p className="lede prose">
        {shown.meta.totalRuns} runs on Mastra {release}, {date}: {dots} with a failure, one dot each, and {sum(base, 'runs')} with
        no kill, not drawn ({sum(base, 'right')} of {sum(base, 'runs')} refunded once and replied).
      </p>
      <table className="board">
        <thead>
          <tr>
            <th>Kill point</th>
            {COLS.map((col) => (
              <th key={col.label} className="cfg">
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.id}>
              <th scope="row">
                <span className="kpill">{p.label}</span>
                <span className="kdesc">{p.desc}</span>
              </th>
              {COLS.map((col) => {
                const c = cell(col.config, col.arm, p.id, release);
                return (
                  <td key={col.label} className={c ? undefined : 'na-cell'}>
                    <span className="cell-label">{col.label}</span>
                    {c ? <CellView c={c} /> : <span className="na">Not run: no such window in this config.</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="legend" aria-hidden="true">
        <span>
          <i className="dot d1" /> refunded once
        </span>
        <span>
          <i className="dot d2" /> refunded twice
        </span>
        <span>
          <i className="dot" /> no refund
        </span>
        <span>
          <i className="dot hollow d1" /> hollow: the run never finished
        </span>
      </div>
    </>
  );
}
