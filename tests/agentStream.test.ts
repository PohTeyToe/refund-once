// Review round 1, finding C3: the Try it panel marked any clean end of stream as done,
// even an HTTP 200 stream that carried an error event, or no events at all.
// Run with: npm test (Node strips the types; no extra dependency).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { end, feed, initialStream } from '../src/agentStream.ts';

const ev = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const run = (...pieces: string[]) => end(pieces.reduce(feed, initialStream()));

test('an error event in a 200 stream is an error, not done', () => {
  const s = run(ev({ type: 'start' }), ev({ type: 'error', payload: { error: { message: 'model failed' } } }));
  assert.equal(s.finished, false);
  assert.equal(s.error, 'model failed');
});

test('an empty stream is an error', () => {
  assert.equal(run().error, 'the stream ended before the agent finished');
});

test('a stream cut off after a tool call is an error', () => {
  const s = run(ev({ type: 'tool-call', payload: { toolName: 'issue_refund', args: { orderId: 'A-1045' } } }));
  assert.equal(s.steps.length, 1);
  assert.match(s.error ?? '', /ended before/);
});

test('a finish with reason error is an error', () => {
  assert.match(run(ev({ type: 'finish', payload: { stepResult: { reason: 'error' } } })).error ?? '', /stopped/);
});

test('a full run with a finish event is done, even when events split across reads', () => {
  const body =
    ev({ type: 'tool-call', payload: { toolName: 'issue_refund', args: { orderId: 'A-1045' } } }) +
    ev({ type: 'tool-result', payload: { toolName: 'issue_refund', result: { status: 'refunded' } } }) +
    ev({ type: 'text-delta', payload: { text: 'Refunded order A-1045.' } }) +
    ev({ type: 'finish', payload: { stepResult: { reason: 'stop' } } });
  const s = run(body.slice(0, 37), body.slice(37, 150), body.slice(150));
  assert.equal(s.error, null);
  assert.equal(s.finished, true);
  assert.deepEqual(
    s.steps.map((x) => x.kind),
    ['call', 'result', 'text'],
  );
});
