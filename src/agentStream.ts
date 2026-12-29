// Reads the agent's server-sent event stream for the Try it panel. Pure, so it can be
// tested without a browser (tests/agentStream.test.ts).
//
// The panel shows "done" only when a finish event arrives with a normal finish reason. An
// error or abort event, a finish with reason error, or a stream that just stops all show as
// an error. A clean close with HTTP 200 is not proof the agent finished.

export type Step = { kind: 'call' | 'result' | 'text'; tool?: string; detail: string };
export type StreamState = { steps: Step[]; finished: boolean; error: string | null; buf: string };

export const initialStream = (): StreamState => ({ steps: [], finished: false, error: null, buf: '' });

const describe = (e: unknown): string => {
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message);
  return JSON.stringify(e) ?? 'unknown error';
};

function applyChunk(s: StreamState, chunk: any): StreamState {
  const p = chunk?.payload ?? {};
  switch (chunk?.type) {
    case 'tool-call':
      return { ...s, steps: [...s.steps, { kind: 'call', tool: p.toolName, detail: JSON.stringify(p.args) }] };
    case 'tool-result':
      return { ...s, steps: [...s.steps, { kind: 'result', tool: p.toolName, detail: JSON.stringify(p.result) }] };
    case 'text-delta':
      return { ...s, steps: [...s.steps, { kind: 'text', detail: p.text ?? '' }] };
    case 'error':
      return { ...s, error: describe(p.error ?? p) };
    case 'abort':
      return { ...s, error: 'the run was aborted' };
    case 'finish': {
      const reason = p.stepResult?.reason;
      if (reason === 'error' || reason === 'tripwire') return { ...s, error: `the agent stopped (${reason})` };
      return { ...s, finished: true };
    }
    default:
      return s;
  }
}

/** Feeds one decoded piece of the response body. Events can split across pieces. */
export function feed(s: StreamState, text: string): StreamState {
  // A lone \r at the end may be half of a \r\n split across reads: hold it back.
  let raw = s.buf + text;
  const hold = raw.endsWith('\r') ? '\r' : '';
  if (hold) raw = raw.slice(0, -1);
  const parts = raw.replace(/\r\n?/g, '\n').split('\n\n');
  let next: StreamState = { ...s, buf: (parts.pop() ?? '') + hold };
  for (const part of parts) {
    const data = part
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).replace(/^ /, ''))
      .join('\n');
    if (!data) continue;
    let chunk: unknown;
    try {
      chunk = JSON.parse(data);
    } catch {
      continue;
    }
    next = applyChunk(next, chunk);
  }
  return next;
}

/** Call when the body ends. Anything short of a finish event is an error. */
export function end(s: StreamState): StreamState {
  const flushed = s.buf.trim() ? feed({ ...s, buf: '' }, s.buf + '\n\n') : s;
  if (flushed.error || flushed.finished) return flushed;
  return { ...flushed, error: 'the stream ended before the agent finished' };
}

export type LiveView = {
  steps: Record<'lookup' | 'refund' | 'paid' | 'returned' | 'reply' | 'done', 'idle' | 'on' | 'again' | 'bad'>;
  orderId: string | null;
  item: string | null;
  refundedCents: number[];
  /** The deployed store had already paid this order: the earlier refund it returned instead. */
  already: { refundId: string; amountCents: number } | null;
  blocked: string | null;
  replyText: string | null;
};

const parse = (s: string): any => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

// Mastra's tool input check answers "Tool input validation failed for X. Please fix ...:\n- field: why".
// Keep the first sentence and the first field line.
function blockedReason(message: string): string {
  const lines = message.split('\n');
  const head = lines[0].replace(/\.?\s*Please fix.*$/, '');
  const field = lines.find((l) => l.startsWith('- '));
  return field ? `${head} (${field.slice(2).replace('Invalid input: ', '')}).` : `${head}.`;
}

/** Maps the live agent's stream onto the same six steps the crash replay draws. */
export function liveView(s: StreamState): LiveView {
  const v: LiveView = {
    steps: { lookup: 'idle', refund: 'idle', paid: 'idle', returned: 'idle', reply: 'idle', done: 'idle' },
    orderId: null,
    item: null,
    refundedCents: [],
    already: null,
    blocked: null,
    replyText: null,
  };
  for (const st of s.steps) {
    const d = parse(st.detail);
    if (st.tool === 'lookup_order' && st.kind === 'call') {
      v.steps.lookup = 'on';
      v.orderId = d?.orderId ?? null;
    }
    if (st.tool === 'lookup_order' && st.kind === 'result') {
      if (d?.found === false) v.steps.lookup = 'bad';
      else v.item = d?.item ?? null;
    }
    if (st.tool === 'issue_refund' && st.kind === 'call') v.steps.refund = v.steps.refund === 'idle' ? 'on' : 'again';
    if (st.tool === 'issue_refund' && st.kind === 'result') {
      if (d?.status === 'already_refunded') {
        v.already = { refundId: d.refundId, amountCents: d.amountCents };
        v.steps.returned = 'on';
      } else if (d?.status === 'refunded') {
        v.refundedCents.push(d.amountCents);
        v.steps.paid = v.refundedCents.length > 1 ? 'again' : 'on';
        v.steps.returned = 'on';
      } else {
        v.steps.refund = 'bad';
        v.blocked = typeof d?.message === 'string' ? blockedReason(d.message) : 'issue_refund did not pay.';
      }
    }
    if (st.tool === 'reply' && st.kind === 'call') {
      v.steps.reply = 'on';
      v.replyText = d?.message ?? null;
    }
  }
  // An error anywhere in the stream outranks a finish event.
  if (s.error) v.steps.done = 'bad';
  else if (s.finished) v.steps.done = 'on';
  return v;
}
