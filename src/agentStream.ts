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
  const parts = (s.buf + text).split('\n\n');
  let next: StreamState = { ...s, buf: parts.pop() ?? '' };
  for (const part of parts) {
    const line = part.split('\n').find((l) => l.startsWith('data: '));
    if (!line) continue;
    let chunk: unknown;
    try {
      chunk = JSON.parse(line.slice(6));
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
