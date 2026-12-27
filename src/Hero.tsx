import { useEffect, useMemo, useRef, useState } from 'react';
import { byRelease, cell as cellOf, findings, headline, RELEASES, type Release } from './data';
import { beats, fmtMs, initialState, money, polled, schedule, type State } from './replay';
import { Track, type Receipt } from './Track';

const REPO = 'https://github.com/PohTeyToe/refund-once';
const issueLink = (n: string) => (
  <a href={findings.issues[n].url} target="_blank" rel="noreferrer">
    #{n}
  </a>
);
type Config = 'single' | 'split';
type Who = 'api' | 'worker' | 'blip';
type Point = 'K0' | 'KM' | 'K1' | 'K2' | 'K3';

function cellKey(config: Config, who: Who, point: Point, guarded: boolean) {
  const arm = guarded ? 'guarded' : 'unguarded';
  if (config === 'single') return `single|${arm}|${point}`;
  if (point === 'K0') return `split|${arm}|K0`;
  if (who === 'blip') return `split|${arm}|K4`;
  if (who === 'worker') return `split|${arm}|K2W`;
  return `split|${arm}|${point}`;
}

const KIND: Record<string, { label: string; issue?: string }> = {
  new: { label: 'Not what the docs describe' },
  known: { label: 'Known issue, since fixed', issue: '33137' },
  documented: { label: 'Documented replay', issue: '25780' },
  expected: { label: 'Expected' },
};
function kindOf(release: Release, config: Config, point: string): { label: string; issue?: string } {
  if (point === 'K0') return { label: 'Baseline, no kill' };
  // findings.json is about 1.89.0. On the later release every run finishes, and the one thing left
  // is the documented replay of a tool whose result wasn't saved.
  if (release !== '1.89.0') return point === 'K2' || point === 'K2W' ? KIND.documented : { label: 'Recovered' };
  const line = findings.statusLines.find(
    (s: any) => s.config === config && (s.point === point || s.point.split(', ').includes(point)),
  );
  return line ? KIND[line.kind] : { label: 'Expected' };
}

function Outcome({ s, amount, finishedMs, answerLost }: { s: State; amount: string; finishedMs: number | null; answerLost: boolean }) {
  if (!s.over) return <p className="outcome pending">Watching the run…</p>;
  let main: string;
  let tone = 'bad';
  if (s.payments >= 2) main = `Refunded twice: ${amount} × ${s.payments}.`;
  else if (s.payments === 1 && s.finished) {
    main = 'Refunded once. Customer told.';
    tone = 'ok';
  } else if (s.payments === 1) main = `Refunded ${amount}. Customer never told.`;
  else main = s.finished ? 'Finished with no refund.' : 'No refund, no reply. The customer waits.';
  let detail: React.ReactNode = null;
  if (!s.finished && s.snapshot === 'deleted' && s.killedAt != null && s.deletedAt != null)
    detail = (
      <>
        The Postgres poll {s.deletedAt - s.killedAt} ms after the kill found the run's state gone
        {s.apiBackAt != null ? <>; the API answered again {fmtMs(s.apiBackAt - s.killedAt)} after it</> : null}.{' '}
        <span className="aside">Polled every 100 ms.</span>
      </>
    );
  else if (!s.finished && s.failedAttempts >= 3) detail = <>Three step attempts, no delay between them. The run failed.</>;
  else if (s.payments >= 2)
    detail = (
      <>
        The run came back and <code>issue_refund</code> ran again with no key, so the payment service paid again. {s.told ? 'Customer told once. ' : ''}
        <span className="aside">The mock payment service pays a second full refund; a real card processor would refuse it.</span>
      </>
    );
  else if (s.guard === 'reuse')
    detail = <>The run came back and <code>issue_refund</code> ran again; its ledger row held the first refund, so it paid nothing. Finished at {fmtMs(finishedMs!)}.</>;
  else if (s.guard === 'reconciled')
    detail = (
      <>
        The run came back and <code>issue_refund</code> ran again; its ledger row was started but never confirmed, so it asked the
        payment service by key, found the first refund and paid nothing. Finished at {fmtMs(finishedMs!)}.
      </>
    );
  else if (answerLost && s.finished)
    detail = (
      <>
        The kill took the model's answer with it, before any tool ran. The model was asked again and gave the refund a new
        tool call id. Nothing had been paid under the first one. Finished at {fmtMs(finishedMs!)}.
      </>
    );
  else if (s.finished && finishedMs != null) detail = <>Finished at {fmtMs(finishedMs)}.</>;
  return (
    <p className={`outcome ${tone}`} aria-live="polite">
      <strong>{main}</strong> <span className="detail">{detail}</span>
    </p>
  );
}

type Pick = { release: Release; config: Config; who: Who; point: Point; guarded: boolean };
// A worker can only die in the K2 window; every other combination is a real cell.
// KM was added for the later release, so the first set has no runs of it.
function normalize(p: Pick): Pick {
  if (p.release === '1.89.0' && p.point === 'KM') return { ...p, point: 'K1' };
  if (p.config === 'split' && p.who === 'worker' && p.point !== 'K0' && p.point !== 'K2') return { ...p, who: 'api' };
  return p;
}

function useReducedMotion() {
  const q = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
  const [on, setOn] = useState(() => q?.matches ?? false);
  useEffect(() => {
    if (!q) return;
    const f = () => setOn(q.matches);
    q.addEventListener('change', f);
    return () => q.removeEventListener('change', f);
  }, [q]);
  return on;
}

export function Hero() {
  const [sel, setSel] = useState<Pick>({ release: '1.91.0', config: 'split', who: 'api', point: 'K2', guarded: false });
  const { release, config, who, point, guarded } = sel;
  const { replays, results, raw, date } = byRelease[release];
  const choose = (next: Partial<Pick>) => setSel((p) => normalize({ ...p, ...next }));
  const reduce = useReducedMotion();
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const raf = useRef<number | null>(null);

  const key = cellKey(config, who, point, guarded);
  const cell = replays[key];
  const deadline = results.meta.deadlineSec as number;
  const bs = useMemo(() => beats(cell, deadline), [cell, deadline]);
  const sch = useMemo(() => schedule(bs), [bs]);
  const total = sch[sch.length - 1].at;

  // Restart the time-lapse whenever the scenario changes. Reduced motion jumps to the end.
  useEffect(() => {
    setT(reduce ? total : 0);
    setPlaying(!reduce);
  }, [release, key, total, reduce]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setT((x) => {
        const nx = x + dt;
        if (nx >= total) {
          setPlaying(false);
          return total;
        }
        return nx;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [playing, total]);

  const shown = sch.filter((x) => x.at <= t).length;
  const state = useMemo(() => bs.slice(0, shown).reduce((s, b) => b.apply(s), initialState(config, polled(cell))), [bs, shown, config, cell]);
  const recent = bs.slice(Math.max(0, shown - 3), shown);
  const clock = shown ? bs[shown - 1].ms : 0;
  const amount = money(cell.amountCents);
  const receipts: Receipt[] = Array.from({ length: state.payments }, (_, i) => ({ label: amount, bad: i > 0 }));
  const baseKind = kindOf(release, config, key.split('|')[2]);
  const kind = guarded && baseKind.label === 'Documented replay' ? { ...baseKind, label: 'Documented replay, guarded' } : baseKind;
  const a = headline.apiCrash;

  const pick = (p: Point) => choose({ point: p, who: config === 'split' && who === 'blip' ? 'api' : who });
  const sockets = [
    ...(release === '1.89.0' ? [] : [{ id: 'KM' as const, at: 1, label: "Kill after the model asks for the refund, before its answer is saved" }]),
    { id: 'K1' as const, at: 2, label: 'Kill after issue_refund starts, before the payment' },
    { id: 'K2' as const, at: 3, label: 'Kill after the payment answers 200, before the tool returns' },
    { id: 'K3' as const, at: 4, label: 'Kill after issue_refund returned, when the model asks for the reply' },
  ].map((s) => ({
    ...s,
    active: point === s.id && !(config === 'split' && who === 'blip'),
    disabled: config === 'split' && who === 'worker' && s.id !== 'K2',
  }));

  const procs = Object.entries(state.procs).map(([name, st]) => ({ name, st }));
  const replay = () => {
    setT(0);
    setPlaying(true);
  };

  // The case the page is about, on both releases: split workers, the API dies right after it pays.
  const k2 = (r: Release, arm: string) => cellOf('split', arm, 'K2', r)!;
  const [lost, twice, once] = [k2('1.89.0', 'unguarded'), k2('1.91.0', 'unguarded'), k2('1.91.0', 'guarded')];
  const cases: { release: Release; guarded: boolean; n: string; what: string; tone: string }[] = [
    { release: '1.89.0', guarded: false, n: `${lost.refundedNotTold}/${lost.runs}`, what: 'refunded, never told', tone: 'red' },
    { release: '1.91.0', guarded: false, n: `${twice.paidTwice}/${twice.runs}`, what: 'refunded twice', tone: 'red' },
    { release: '1.91.0', guarded: true, n: `${once.right}/${once.runs}`, what: 'refunded once', tone: 'green' },
  ];

  return (
    <section className="hero" aria-label="Crash replay">
      <div className="hero-head">
        <h1>An AI agent pays a refund, then crashes. Does the customer get paid twice?</h1>
        <p className="hero-answer">
          If it dies right after the payment and nothing marks the refund as a repeat, yes. The agent restarts, finds no saved result and pays
          it again. I killed a small refund agent on purpose at six points and counted what a mock payment service paid out.
        </p>
        <p className="hero-source">
          The three cases below kill the API of a Mastra agent right after it pays. On Mastra 1.89.0 ({byRelease['1.89.0'].date}) {a.runs - a.finished} of {a.runs} runs
          killed mid-step were lost, {a.refundedNotTold} of them after the refund. I added that to {issueLink('33137')}, where a fix was already in review;
          it shipped in 1.90.0. Now the run comes back and the refund tool runs again, so something has to recognise the repeat.{' '}
          <a href="#guards">Which guards hold, and on which frameworks</a>
        </p>
        <div className="cases" role="group" aria-label="Same kill, three cases">
          {cases.map((c) => (
            <button
              key={c.release + c.guarded}
              aria-pressed={config === 'split' && who === 'api' && point === 'K2' && release === c.release && guarded === c.guarded}
              onClick={() => choose({ release: c.release, guarded: c.guarded, config: 'split', who: 'api', point: 'K2' })}
            >
              <span className="case-label">
                {c.release}, {c.guarded ? 'key + ledger' : 'no key'}
              </span>
              <b className={c.tone}>{c.n}</b> {c.what}
            </button>
          ))}
        </div>
      </div>

      <div className="machine">
        <div className="controls" role="group" aria-label="Scenario">
          <div className="seg" role="group" aria-label="Mastra release">
            <span className="seg-label">Mastra</span>
            {RELEASES.map((r) => (
              <button key={r} aria-pressed={release === r} onClick={() => choose({ release: r })}>
                {r}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Setup">
            <span className="seg-label">Setup</span>
            {(['single', 'split'] as const).map((c) => (
              <button key={c} aria-pressed={config === c} onClick={() => choose({ config: c })}>
                {c === 'single' ? 'One process' : 'Split workers'}
              </button>
            ))}
          </div>
          {config === 'split' && (
            <div className="seg" role="group" aria-label="What fails">
              <span className="seg-label">What fails</span>
              {(
                [
                  ['api', 'API dies'],
                  ['worker', 'Worker dies'],
                  ['blip', '503s, 150 ms'],
                ] as const
              ).map(([w, label]) => (
                <button
                  key={w}
                  aria-pressed={who === w && point !== 'K0'}
                  onClick={() => {
                    choose({ who: w, point: w === 'worker' || point === 'K0' ? 'K2' : point });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div className="seg" role="group" aria-label="Kill">
            <button aria-pressed={point === 'K0'} onClick={() => choose({ point: 'K0', who: 'api' })}>
              No kill
            </button>
          </div>
          <label className="toggle">
            <input type="checkbox" checked={guarded} onChange={(e) => choose({ guarded: e.target.checked })} />
            <span className="knob" aria-hidden="true" />
            Idempotency key + ledger
          </label>
        </div>

        <p className="hint">
          Where it dies: click a <b>bolt</b> on the track. Each replay is a real logged run on {release}, {date}.
        </p>
        <Track
          steps={state.steps}
          receipts={receipts}
          sockets={sockets}
          onSocket={(id) => pick(id as Point)}
          blip={config === 'split' && who === 'blip' && point !== 'K0' ? { at: 2, on: state.procs.api === 'blip' } : null}
          killFired={state.killedAt != null}
          guard={state.guard}
        />

        <div className="procs" aria-label="Processes">
          {procs.map((p) => (
            <span key={p.name} className={`proc ${p.st}`}>
              <i aria-hidden="true" />
              {p.name === 'single' ? 'mastra' : p.name}
              <em>{p.st === 'dead' ? 'killed' : p.st === 'starting' ? 'restarting' : p.st === 'blip' ? '503' : 'up'}</em>
            </span>
          ))}
          {state.snapshot !== 'unpolled' && (
            <span className={`proc pg ${state.snapshot}`}>
              <i aria-hidden="true" />
              Postgres snapshot<em>{state.snapshot === 'deleted' ? 'gone' : state.snapshot}</em>
            </span>
          )}
          {config === 'split' && state.failedAttempts > 0 && (
            <span className="proc attempts">
              <i aria-hidden="true" />
              Step attempts failed<em>{state.failedAttempts}</em>
            </span>
          )}
        </div>

        <div className="ticker" aria-hidden="true">
          {recent.map((b, i) => (
            <div key={`${shown}-${i}`} className={`tick ${b.tone}${i === recent.length - 1 ? ' now' : ''}`}>
              <span className="ts">+{fmtMs(b.ms)}</span>
              {b.text}
            </div>
          ))}
        </div>

        <div className="result">
          <Outcome s={{ ...state, over: shown === bs.length }} amount={amount} finishedMs={cell.finishedMs} answerLost={point === 'KM'} />
          <div className="proof">
            <span className={`kind kind-${kind.label === 'Not what the docs describe' ? 'new' : 'other'}`}>{kind.label}</span>{' '}
            {kind.issue ? <>({issueLink(kind.issue)}) </> : null}
            Real run <a href={`${REPO}/tree/main/${raw}/${cell.stack}`}>{cell.runTag}</a>, time-lapsed from its log
            (clock +{fmtMs(clock)}). {cell.sameOutcome} of {cell.runs} runs here ended this way. Scripted model.
          </div>
          <div className="playback">
            <button onClick={() => (playing ? setPlaying(false) : t >= total ? replay() : setPlaying(true))}>
              {playing ? 'Pause' : t >= total ? 'Replay' : 'Play'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
