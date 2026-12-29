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

test('the live view lights the six steps from a real-shaped stream', async () => {
  const { liveView } = await import('../src/agentStream.ts');
  const body =
    ev({ type: 'tool-call', payload: { toolName: 'lookup_order', args: { orderId: 'A-1047' } } }) +
    ev({ type: 'tool-result', payload: { toolName: 'lookup_order', result: { found: true, item: 'Chef knife, 8 inch', amountCents: 12900 } } }) +
    ev({ type: 'tool-call', payload: { toolName: 'issue_refund', args: { orderId: 'A-1047', amountCents: 12900 } } }) +
    ev({ type: 'tool-result', payload: { toolName: 'issue_refund', result: { status: 'refunded', refundId: 're_1', amountCents: 12900 } } }) +
    ev({ type: 'tool-call', payload: { toolName: 'reply', args: { orderId: 'A-1047', message: 'Your refund of $129.00 is on its way.' } } }) +
    ev({ type: 'finish', payload: { stepResult: { reason: 'stop' } } });
  const v = liveView(run(body));
  assert.deepEqual(v.steps, { lookup: 'on', refund: 'on', paid: 'on', returned: 'on', reply: 'on', done: 'on' });
  assert.deepEqual(v.refundedCents, [12900]);
  assert.equal(v.item, 'Chef knife, 8 inch');
  assert.match(v.replyText ?? '', /\$129\.00/);
});

test('an unknown order shows the lookup miss and the blocked refund, not a payment', async () => {
  const { liveView } = await import('../src/agentStream.ts');
  const body =
    ev({ type: 'tool-call', payload: { toolName: 'lookup_order', args: { orderId: 'Z-9999' } } }) +
    ev({ type: 'tool-result', payload: { toolName: 'lookup_order', result: { found: false, orderId: 'Z-9999' } } }) +
    ev({ type: 'tool-call', payload: { toolName: 'issue_refund', args: { orderId: 'Z-9999' } } }) +
    ev({ type: 'tool-result', payload: { toolName: 'issue_refund', result: { error: true, message: 'Tool input validation failed for issue_refund. Please fix the following errors and try again:\n- amountCents: Invalid input: expected number, received undefined\n\nProvided arguments: {}' } } }) +
    ev({ type: 'finish', payload: { stepResult: { reason: 'stop' } } });
  const v = liveView(run(body));
  assert.equal(v.steps.lookup, 'bad');
  assert.equal(v.steps.refund, 'bad');
  assert.equal(v.steps.paid, 'idle');
  assert.deepEqual(v.refundedCents, []);
  assert.equal(v.blocked, 'Tool input validation failed for issue_refund (amountCents: expected number, received undefined).');
});

test('CRLF framing and data: without a space both parse', () => {
  const crlf = (o: unknown) => `data: ${JSON.stringify(o)}\r\n\r\n`;
  const tight = (o: unknown) => `data:${JSON.stringify(o)}\n\n`;
  const s = run(crlf({ type: 'tool-call', payload: { toolName: 'lookup_order', args: { orderId: 'A-1042' } } }), tight({ type: 'text-delta', payload: { text: 'ok' } }), crlf({ type: 'finish', payload: { stepResult: { reason: 'stop' } } }));
  assert.equal(s.steps.length, 2);
  assert.equal(s.finished, true);
  assert.equal(s.error, null);
});

test('an error followed by a finish still shows the run as failed', async () => {
  const { liveView } = await import('../src/agentStream.ts');
  const s = run(ev({ type: 'error', payload: { error: { message: 'boom' } } }), ev({ type: 'finish', payload: { stepResult: { reason: 'stop' } } }));
  assert.equal(liveView(s).steps.done, 'bad');
});

test('a second request for a refunded order shows the earlier refund and no payment', async () => {
  const { liveView } = await import('../src/agentStream.ts');
  const body =
    ev({ type: 'tool-call', payload: { toolName: 'lookup_order', args: { orderId: 'A-1047' } } }) +
    ev({ type: 'tool-result', payload: { toolName: 'lookup_order', result: { found: true, item: 'Chef knife, 8 inch', amountCents: 12900 } } }) +
    ev({ type: 'tool-call', payload: { toolName: 'issue_refund', args: { orderId: 'A-1047', amountCents: 12900 } } }) +
    ev({ type: 'tool-result', payload: { toolName: 'issue_refund', result: { status: 'already_refunded', refundId: 're_1', amountCents: 12900 } } }) +
    ev({ type: 'finish', payload: { stepResult: { reason: 'stop' } } });
  const v = liveView(run(body));
  assert.deepEqual(v.refundedCents, []);
  assert.equal(v.steps.paid, 'idle');
  assert.deepEqual(v.already, { refundId: 're_1', amountCents: 12900 });
});

test('a CRLF split across two reads does not invent an event boundary', () => {
  const event = `data: ${JSON.stringify({ type: 'error', payload: { error: { message: 'boom' } } })}\r\n\r\n`;
  const cut = event.indexOf('\r\n') + 1; // between the \r and the \n
  const finish = `data: ${JSON.stringify({ type: 'finish', payload: { stepResult: { reason: 'stop' } } })}\r\n\r\n`;
  const s = run(event.slice(0, cut), event.slice(cut) + finish);
  assert.equal(s.error, 'boom');
});
