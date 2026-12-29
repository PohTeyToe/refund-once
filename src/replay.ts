// Turns one logged run (data/replays.json) into the beats the first screen plays. Pure, so the
// tests can check that replaying every run's log ends where that run's record says it ended.

export type REv = { ms: number; ev: string; role: string; [k: string]: any };
export type ReplayCell = {
  runTag: string;
  stack: string;
  status: string;
  refunds: number;
  replies: number;
  finished: boolean;
  finishedMs: number | null;
  orderId: string;
  amountCents: number;
  killedRole: string | null;
  apiCrash: Record<string, any> | null;
  runs: number;
  sameOutcome: number;
  outcomes: Record<string, number>;
  events: REv[];
};

export const STEPS = [
  { id: 'lookup', label: 'lookup' },
  { id: 'refund', label: 'refund' },
  { id: 'paid', label: 'paid' },
  { id: 'returned', label: 'returned' },
  { id: 'reply', label: 'reply' },
  { id: 'done', label: 'done' },
] as const;
export type StepId = (typeof STEPS)[number]['id'];
export type StepState = 'idle' | 'on' | 'again' | 'bad';
export type Proc = 'up' | 'dead' | 'starting' | 'blip';

export type State = {
  steps: Record<StepId, StepState>;
  payments: number;
  procs: Record<string, Proc>;
  /** 'unpolled': this run's log has no snapshot polling, so nothing is known either way. */
  snapshot: 'unpolled' | 'none' | 'running' | 'deleted' | 'cleared';
  failedAttempts: number;
  guard: 'reuse' | 'reconciled' | null;
  killedAt: number | null;
  deletedAt: number | null;
  apiBackAt: number | null;
  told: boolean;
  finished: boolean;
  over: boolean;
};

export type Beat = { ms: number; text: string; tone: 'plain' | 'bad' | 'ok' | 'gap'; apply: (s: State) => State };

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const set = (s: State, id: StepId, v: StepState): State => ({ ...s, steps: { ...s.steps, [id]: v } });
const lit = (s: State, id: StepId): State => set(s, id, s.steps[id] === 'idle' ? 'on' : 'again');

export function initialState(config: 'single' | 'split', polled = false): State {
  return {
    steps: { lookup: 'idle', refund: 'idle', paid: 'idle', returned: 'idle', reply: 'idle', done: 'idle' },
    payments: 0,
    procs: config === 'single' ? { single: 'up' } : { api: 'up', 'worker-1': 'up', 'worker-2': 'up' },
    snapshot: polled ? 'none' : 'unpolled',
    failedAttempts: 0,
    guard: null,
    killedAt: null,
    deletedAt: null,
    apiBackAt: null,
    told: false,
    finished: false,
    over: false,
  };
}

const PROC_NAME: Record<string, string> = { api: 'the API', single: 'the process', 'worker-1': 'worker 1', 'worker-2': 'worker 2' };

/** The beats for one run, in log order, with the text the ticker shows for each. */
export function beats(c: ReplayCell, deadlineSec: number): Beat[] {
  const out: Beat[] = [];
  const amount = money(c.amountCents);
  const hasReady = c.events.some((e) => e.ev === 'proc_ready');
  let payments = 0;
  let refundStarts = 0;
  let failed = 0;
  let killed = false;
  let snapRunning = false;
  const answerLost = c.events.some((e) => e.ev === 'kill' && e.point === 'KM');
  let asked = 0;
  for (const e of c.events) {
    const role = e.role;
    switch (e.ev) {
      case 'run_start':
        out.push({ ms: e.ms, tone: 'plain', text: `Customer asks for a refund on order ${c.orderId}.`, apply: (s) => s });
        break;
      case 'tool_start':
        if (e.tool === 'lookup_order') out.push({ ms: e.ms, tone: 'plain', text: 'lookup_order finds the order.', apply: (s) => lit(s, 'lookup') });
        else if (e.tool === 'issue_refund') {
          refundStarts++;
          const again = refundStarts > 1;
          out.push({ ms: e.ms, tone: again ? 'bad' : 'plain', text: again ? 'issue_refund runs again.' : 'issue_refund starts.', apply: (s) => lit(s, 'refund') });
        } else if (e.tool === 'reply')
          out.push({ ms: e.ms, tone: 'ok', text: 'reply goes out to the customer.', apply: (s) => ({ ...lit(s, 'reply'), told: true }) });
        break;
      case 'payment_ok': {
        payments++;
        const second = payments > 1;
        out.push({
          ms: e.ms,
          tone: second ? 'bad' : 'plain',
          text: second ? `Payment service: 200 again. A second ${amount} refund.` : `Payment service: 200. ${amount} refunded.`,
          apply: (s) => ({ ...lit(s, 'paid'), payments: s.payments + 1 }),
        });
        break;
      }
      case 'tool_return':
        if (e.tool === 'issue_refund') out.push({ ms: e.ms, tone: 'plain', text: 'issue_refund returns its result.', apply: (s) => lit(s, 'returned') });
        break;
      case 'guard_reuse':
        out.push({
          ms: e.ms,
          tone: 'ok',
          text: 'Ledger row says done. Return the saved refund, pay nothing.',
          apply: (s) => ({ ...set(s, 'returned', 'on'), guard: 'reuse' }),
        });
        break;
      case 'guard_reconciled':
        out.push({
          ms: e.ms,
          tone: 'ok',
          text: 'Ledger row started, never confirmed. The payment service finds the refund by key. Pay nothing.',
          apply: (s) => ({ ...set(s, 'returned', 'on'), guard: 'reconciled' }),
        });
        break;
      case 'kill': {
        killed = true;
        const who = e.killedRole ?? role;
        out.push({
          ms: e.ms,
          tone: 'bad',
          text: `SIGKILL to ${PROC_NAME[who] ?? who} (${e.point}).`,
          apply: (s) => ({ ...s, procs: { ...s.procs, [who]: 'dead' }, killedAt: e.ms }),
        });
        break;
      }
      case 'proc_start': {
        const p = e.proc as string;
        const waits = p === 'api' && hasReady;
        out.push({
          ms: e.ms,
          tone: 'plain',
          text: `${PROC_NAME[p] ?? p} restarts.`.replace(/^t/, 'T').replace(/^w/, 'W'),
          apply: (s) => ({ ...s, procs: { ...s.procs, [p]: waits ? 'starting' : 'up' } }),
        });
        break;
      }
      case 'proc_ready':
        out.push({
          ms: e.ms,
          tone: 'plain',
          text: 'The API answers again.',
          apply: (s) => ({ ...s, procs: { ...s.procs, [e.proc]: 'up' }, apiBackAt: e.ms }),
        });
        break;
      case 'blip_start':
        out.push({
          ms: e.ms,
          tone: 'bad',
          text: 'The API answers 503 for 150 ms.',
          apply: (s) => ({ ...s, procs: { ...s.procs, api: 'blip' } }),
        });
        out.push({ ms: e.ms + 150, tone: 'plain', text: 'The API is healthy again.', apply: (s) => ({ ...s, procs: { ...s.procs, api: 'up' } }) });
        break;
      case 'proxy_req': {
        if (e.status === 200) {
          out.push({ ms: e.ms, tone: 'ok', text: `${e.from} picks the step up again: 200.`, apply: (s) => s });
          break;
        }
        failed++;
        const n = failed;
        out.push({
          ms: e.ms,
          tone: 'bad',
          text: `${e.from} sends the step to the API: ${e.status === 0 ? e.error : e.status}. Attempt ${n}.`,
          apply: (s) => ({ ...s, failedAttempts: n }),
        });
        break;
      }
      case 'snapshot_state': {
        const rows = (e.rows as string[]) ?? [];
        if (rows.length && !snapRunning && !killed) {
          snapRunning = true;
          out.push({ ms: e.ms, tone: 'plain', text: 'Postgres saves the run snapshot.', apply: (s) => ({ ...s, snapshot: 'running' }) });
        } else if (!rows.length && killed && snapRunning) {
          snapRunning = false;
          // A run that finished has its rows cleared at the end; only a lost run leaves nothing to recover.
          if (c.finished) {
            out.push({ ms: e.ms, tone: 'plain', text: "Postgres clears the finished run's snapshot.", apply: (s) => ({ ...s, snapshot: 'cleared' }) });
            break;
          }
          out.push({
            ms: e.ms,
            tone: 'bad',
            text: "Postgres poll: the run's snapshot rows are gone. Nothing left to recover.",
            apply: (s) => ({ ...s, snapshot: 'deleted', deletedAt: e.ms }),
          });
        }
        break;
      }
      case 'model_step':
        // Only worth a line when the kill took the model's answer with it (KM).
        if (e.decision === 'issue_refund' && answerLost) {
          asked++;
          out.push({
            ms: e.ms,
            tone: 'plain',
            text: asked > 1 ? 'The model is asked again and answers with a new tool call id.' : 'The model asks for issue_refund. Its answer is not saved yet.',
            apply: (s) => s,
          });
        }
        if (e.decision === 'final_text' && c.finishedMs == null)
          out.push({ ms: e.ms, tone: 'plain', text: 'The model writes its final message.', apply: (s) => s });
        break;
      default:
        break;
    }
  }
  if (c.finishedMs != null)
    out.push({
      ms: c.finishedMs,
      tone: 'ok',
      text: 'Final message saved to Postgres. Run finished.',
      apply: (s) => ({ ...lit(s, 'done'), finished: true, over: true }),
    });
  else
    out.push({
      ms: deadlineSec * 1000,
      tone: 'bad',
      text: `${deadlineSec} s deadline. No final message.`,
      apply: (s) => ({ ...set(s, 'done', 'bad'), over: true }),
    });
  out.sort((a, b) => a.ms - b.ms);
  return out;
}

/** The end state of a run: every beat applied. */
export const polled = (c: ReplayCell) => c.events.some((e) => e.ev === 'snapshot_state');

export const finalState = (c: ReplayCell, config: 'single' | 'split', deadlineSec: number) =>
  beats(c, deadlineSec).reduce((s, b) => b.apply(s), initialState(config, polled(c)));

/** Wall-clock delay before each beat in the time-lapse. Short steps get room to be seen,
 *  long silences are squeezed and announced. */
export function schedule(bs: Beat[]): { at: number; gapMs: number }[] {
  let at = 400;
  return bs.map((b, i) => {
    const gapMs = i === 0 ? 0 : b.ms - bs[i - 1].ms;
    if (i > 0) at += gapMs > 1500 ? 1300 : Math.min(Math.max(gapMs * 1.4, 280), 700);
    return { at, gapMs };
  });
}

export const fmtMs = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
export { money };
