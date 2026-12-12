// Review round 1, finding C2: a replay that lands after its run ended must count against
// that run, not the next one.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { attribute } from '../harness/attribution';

const runA = { runTag: 'A', orderId: 'A-1043', t0: 1000, tEnd: 2000 };
const runB = { runTag: 'B', orderId: 'A-1044', t0: 2001, tEnd: 3000 };
const events = [
  { ev: 'tool_start', t: 1100, tool: 'issue_refund', toolCallId: 'call_a', orderId: 'A-1043' },
  { ev: 'tool_start', t: 2100, tool: 'issue_refund', toolCallId: 'call_b', orderId: 'A-1044' },
];

test('a late replay of run A, tagged with run B, is counted against A', () => {
  const pays = [
    { orderId: 'A-1043', toolCallId: 'call_a', runTag: 'A', outcome: 'paid' },
    { orderId: 'A-1044', toolCallId: 'call_b', runTag: 'B', outcome: 'paid' },
    // arrived during B; the old store tagged it with the run the harness started last
    { orderId: 'A-1043', toolCallId: 'call_a', runTag: 'B', outcome: 'paid' },
  ];
  const { byRun, mislabelled, orphans } = attribute(pays, [runA, runB], events);
  assert.equal(byRun.get('A')!.length, 2);
  assert.equal(byRun.get('B')!.length, 1);
  assert.equal(mislabelled.length, 1);
  assert.equal(orphans.length, 0);
});

test('a record whose tool call no run started is an orphan, not a refund', () => {
  const { byRun, orphans } = attribute([{ orderId: 'A-1044', toolCallId: 'call_x', runTag: 'B' }], [runA, runB], events);
  assert.equal(byRun.get('B')!.length, 0);
  assert.equal(orphans.length, 1);
});

test('the mock store tags a payment with the run that sent it, not the run started last', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'refund-once-store-'));
  const port = 17000 + Math.floor(Math.random() * 2000);
  const proc = spawn(process.execPath, ['--import', 'tsx', 'payments/server.ts'], {
    env: { ...process.env, STORE_PORT: String(port), BENCH_CTRL_DIR: dir },
    stdio: 'ignore',
  });
  try {
    const url = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 100; i++) {
      if (await fetch(`${url}/orders/A-1043`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    // The harness has moved on to run B; a replay from run A arrives.
    await fetch(`${url}/_bench/run`, { method: 'POST', body: JSON.stringify({ runTag: 'B' }) });
    await fetch(`${url}/refunds`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-bench-run': 'A' },
      body: JSON.stringify({ orderId: 'A-1043', amountCents: 8900, toolCallId: 'call_a' }),
    });
    const rec = JSON.parse(readFileSync(join(dir, 'payments.jsonl'), 'utf8').trim());
    assert.equal(rec.runTag, 'A');
  } finally {
    proc.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
