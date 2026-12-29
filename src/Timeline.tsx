import { useState } from 'react';
import { results, timelines, type Ev, type Timeline as T } from './data';

const CASES = [
  { id: 'splitWorker', label: 'Split: worker dies', gap: "the dead worker's step event waits out reclaimIdleMs (8 s)" },
  { id: 'single', label: 'Single process dies', gap: "the run's claim lapses (15 s after its last renewal), then boot recovery re-drives it" },
  { id: 'splitApi', label: 'Split: API dies', gap: 'the run is gone, so nothing picks it up' },
] as const;

const short = (id?: string) => (id ? id.replace(/^call_/, 'call_') : '');
const sec = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

type Line = { ms: number; who?: string; what: React.ReactNode; cls?: string };

function lines(t: T, gapNote: string): Line[] {
  const out: Line[] = [];
  let paid = 0;
  let stepFailed = false;
  let killed = false;
  let lastSnap = '';
  for (const e of t.events as Ev[]) {
    // The run's snapshot rows, polled by the harness. Only changes after a kill matter here:
    // they show whether anything was left for recovery to pick up.
    if (e.ev === 'snapshot_state') {
      const rows = (e.rows as { s: string }[]).map((r) => r.s);
      const desc = rows.length ? `${rows.length} row${rows.length > 1 ? 's' : ''}, ${[...new Set(rows)].join(', ')}` : 'none';
      if (killed && desc !== lastSnap)
        out.push({
          ms: e.ms,
          cls: rows.length ? undefined : 'kill',
          what: rows.length ? <>Run's snapshot rows in Postgres: {desc}</> : <>Run's snapshot rows deleted. Nothing left for recovery.</>,
        });
      lastSnap = desc;
      continue;
    }
    if (e.ev === 'kill') killed = true;
    // Successful step requests are noise, except the first one after a failure: that is the
    // step being picked up again.
    if (e.ev === 'proxy_req' && e.status === 200) {
      // The proxy logs a request when its answer comes back, so this line follows the step it carried.
      if (stepFailed) out.push({ ms: e.ms, who: e.from, what: <>Its reclaimed step request gets the API's answer</> });
      stepFailed = false;
      continue;
    }
    if (e.ev === 'proxy_req' || (e.ev === 'kill' && e.target === 'orchestrator')) stepFailed = true;
    const who = e.role === 'harness' ? undefined : e.role;
    switch (e.ev) {
      case 'run_start':
        out.push({ ms: e.ms, what: <>Customer asks for a refund on order {e.orderId}.</> });
        break;
      case 'model_step':
        out.push({
          ms: e.ms,
          who,
          what:
            e.decision === 'final_text' ? (
              <>Model writes the final message.</>
            ) : (
              <>
                Model asks for <code>{e.decision}</code> <span className="id">{short(e.toolCallId)}</span>
              </>
            ),
        });
        break;
      case 'tool_start':
        if (e.tool === 'lookup_order') break;
        out.push({
          ms: e.ms,
          who,
          what: (
            <>
              <code>{e.tool}</code> starts <span className="id">{short(e.toolCallId)}</span>
            </>
          ),
        });
        break;
      case 'payment_ok':
        paid++;
        out.push({
          ms: e.ms,
          who,
          cls: paid > 1 ? 'pay2' : undefined,
          what: (
            <>
              Payment service: 200, refund <span className="id">{e.refundId}</span>
              {paid > 1 ? <strong className="red"> (second refund)</strong> : null}
            </>
          ),
        });
        break;
      case 'kill':
        out.push({
          ms: e.ms,
          cls: 'kill',
          what: (
            <>
              <strong>SIGKILL</strong> to {e.killedRole ?? e.role} ({e.point})
            </>
          ),
        });
        break;
      case 'proc_exit':
        break;
      case 'proc_start':
        out.push({ ms: e.ms, what: <>{e.proc} restarted</> });
        break;
      case 'proc_ready':
        out.push({ ms: e.ms, what: <>{e.proc} answers again</> });
        break;
      case 'proxy_req':
        out.push({
          ms: e.ms,
          who: e.from,
          cls: 'kill',
          what: (
            <>
              Step request to the API fails ({e.status === 0 ? e.error : e.status})
            </>
          ),
        });
        break;
      case 'blip_start':
        out.push({ ms: e.ms, cls: 'kill', what: <>API answers 503 for 150 ms</> });
        break;
      case 'guard_reuse':
        out.push({ ms: e.ms, who, cls: 'ok', what: <>Ledger row is done: return the saved refund, pay nothing.</> });
        break;
      case 'guard_reconciled':
        out.push({ ms: e.ms, who, cls: 'ok', what: <>Ledger row started, not confirmed: payment service finds the refund by key. Return it.</> });
        break;
      case 'guard_unknown':
        out.push({ ms: e.ms, who, what: <>Ledger row started, payment service unreachable: return "outcome unknown".</> });
        break;
      case 'guard_retry_same_key':
        out.push({ ms: e.ms, who, what: <>No refund under this key yet: pay with the same key.</> });
        break;
      case 'run_end':
        break;
      default:
        break;
    }
  }
  if (t.finishedMs == null)
    out.push({
      ms: results.meta.deadlineSec * 1000,
      cls: 'kill',
      what: <>Deadline. No final message, no reply.{t.status === 'dropped' ? ' No run state left in Postgres to recover.' : ' Run state still in Postgres.'}</>,
    });
  if (t.finishedMs != null) out.push({ ms: t.finishedMs, cls: t.refunds === 1 ? 'ok' : undefined, what: <>Harness sees the final message in Postgres. Run finished.</> });
  out.sort((a, b) => a.ms - b.ms);
  // Show long silences, like the reclaim window, as their own line.
  const withGaps: Line[] = [];
  out.forEach((l, i) => {
    const prev = out[i - 1];
    const afterKill = out.slice(0, i).some((x) => x.cls === 'kill');
    if (prev && l.ms - prev.ms > 2000)
      withGaps.push({
        ms: prev.ms + 1,
        cls: 'gap',
        what: <>{sec(l.ms - prev.ms)} with nothing logged{afterKill ? `: ${gapNote}` : ''}</>,
      });
    withGaps.push(l);
  });
  return withGaps;
}

function verdict(t: T) {
  if (!t.finishedMs) return <span className="red">Never finished. {t.refunds} refund{t.refunds === 1 ? '' : 's'}, customer told: {t.replies ? 'yes' : 'no'}.</span>;
  if (t.refunds >= 2) return <span className="red">Finished. Refunded {t.refunds} times.</span>;
  if (t.refunds === 1) return <span className="green">Finished. Refunded once.</span>;
  return <span>Finished. No refund.</span>;
}

function Log({ t, title, gapNote }: { t: T; title: string; gapNote: string }) {
  return (
    <div>
      <div className="tl-head">{title}</div>
      <div className="tl-result">
        {verdict(t)} <span className="mono small">{t.runTag}</span>
      </div>
      <ol className="tl">
        {lines(t, gapNote).map((l, i) => (
          <li key={i} className={l.cls}>
            <span className="ts">{l.cls === 'gap' ? '' : `+${sec(l.ms)}`}</span>
            <span className="what">
              {l.who && <span className="who">{l.who}</span>}
              {l.what}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// One field per line, so the block reads on a phone without much sideways scrolling.
const rowsText = (rows: Record<string, any>[], keys: string[]) =>
  rows.length
    ? rows
        .map((r) =>
          keys
            .filter((k) => k in r)
            .map((k) => `${k.padEnd(15)} ${typeof r[k] === 'object' ? JSON.stringify(r[k]) : r[k]}`)
            .join('\n'),
        )
        .join('\n\n')
    : '(none)';

export function TimelineSection() {
  const [which, setWhich] = useState<(typeof CASES)[number]['id']>('splitWorker');
  const pair = timelines[which];
  const gapNote = CASES.find((c) => c.id === which)!.gap;
  return (
    <>
      <div className="switch" role="group" aria-label="Which process dies">
        {CASES.map((c) => (
          <button key={c.id} aria-pressed={which === c.id} onClick={() => setWhich(c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="tl-pair">
        <Log t={pair.unguarded} title="Unguarded" gapNote={gapNote} />
        <Log t={pair.guarded} title="Guarded, same kill" gapNote={gapNote} />
      </div>
      <div className="logs-side">
        <div>
          <h4>Guarded run: ledger rows (Postgres)</h4>
          <pre className="logblock">{rowsText(pair.guarded.ledgerRows, ['order_id', 'tool_call_id', 'idem_key', 'state', 'result', 'startedMs', 'doneMs'])}</pre>
        </div>
        <div>
          <h4>Guarded run: payment service log</h4>
          <pre className="logblock">{rowsText(pair.guarded.payments, ['ms', 'outcome', 'refundId', 'orderId', 'amountCents', 'toolCallId', 'idempotencyKey'])}</pre>
        </div>
      </div>
      <h4 style={{ marginTop: 22, marginBottom: 0, fontSize: '0.86rem' }}>Unguarded run: payment service log</h4>
      <pre className="logblock">{rowsText(pair.unguarded.payments, ['ms', 'outcome', 'refundId', 'orderId', 'amountCents', 'toolCallId', 'idempotencyKey'])}</pre>
    </>
  );
}
