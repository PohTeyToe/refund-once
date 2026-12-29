// The first screen replays one logged run per cell. These tests hold the replay to the data:
// replaying a run's log must end where that run's record says it ended, and the "same ending
// in N of M runs" line must agree with the scoreboard in results.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { beats, finalState, schedule, type ReplayCell } from '../src/replay.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const replays = read('replays.json').cells as Record<string, ReplayCell>;
const deadline = read('results.json').meta.deadlineSec as number;

for (const [release, dir] of [['1.89.0', ''], ['1.91.0', '1.91.0/']]) checkRelease(release, dir);

function checkRelease(release: string, dir: string) {
  const replays = read(`${dir}replays.json`).cells as Record<string, ReplayCell>;
  const results = read(`${dir}results.json`);
  const runsOf = (stack: string) => read(`${dir}runs/${stack}.json`) as Record<string, any>[];

  test(`${release}: there is one replay for every scoreboard cell`, () => {
    const keys = results.cells.map((c: any) => `${c.config}|${c.arm}|${c.point}`).sort();
    assert.deepEqual(Object.keys(replays).sort(), keys);
  });

  for (const [key, c] of Object.entries(replays)) {
    const [config] = key.split('|') as ['single' | 'split'];
    test(`${release} ${key}: replaying ${c.runTag} ends as its run record says`, () => {
      const rec = runsOf(c.stack).find((r) => r.runTag === c.runTag)!;
      assert.ok(rec, 'the run exists in data/runs');
      const s = finalState(c, config, deadline);
      assert.equal(s.payments, rec.refunds, 'refunds paid');
      assert.equal(s.told, rec.replies > 0, 'customer told');
      assert.equal(s.finished, rec.finished, 'finished');
      assert.equal(s.over, true);
    });
    test(`${release} ${key}: "same ending" count agrees with results.json`, () => {
      const cell = results.cells.find((x: any) => `${x.config}|${x.arm}|${x.point}` === key);
      assert.equal(c.runs, cell.runs);
      const total = Object.values(c.outcomes).reduce((a, b) => a + b, 0);
      assert.equal(total, cell.runs);
      assert.equal(c.sameOutcome, Math.max(...Object.values(c.outcomes)));
      assert.equal(c.status in cell.statuses, true);
    });
  }
}

test('1.89.0 numbers people have quoted stay as recorded', () => {
  const h = read('headline.json').apiCrash;
  assert.equal(read('results.json').meta.totalRuns, 332);
  assert.deepEqual([h.runs, h.finished, h.refundedNotTold, h.lastFailAfterKillMsMax], [120, 0, 80, 227]);
});

test('on 1.91.0 a finished run clears its snapshot and nothing reads as lost', () => {
  const s = finalState((read('1.91.0/replays.json').cells as Record<string, ReplayCell>)['split|unguarded|K2'], 'split', deadline);
  assert.equal(s.finished, true);
  assert.notEqual(s.snapshot, 'deleted');
  assert.equal(s.deletedAt, null);
  assert.equal(s.payments, 2);
});

test('the API crash replay shows the state deleted before the API answered again', () => {
  const s = finalState(replays['split|unguarded|K2'], 'split', deadline);
  assert.equal(s.snapshot, 'deleted');
  assert.equal(s.failedAttempts, 3);
  assert.ok(s.deletedAt! < s.apiBackAt!);
  assert.equal(s.payments, 1);
  assert.equal(s.told, false);
});

test('the guarded single-process K2 replay pays once and says why', () => {
  const s = finalState(replays['single|guarded|K2'], 'single', deadline);
  assert.equal(s.payments, 1);
  assert.equal(s.guard, 'reconciled');
  assert.equal(s.steps.refund, 'again');
});

test('long silences are squeezed, short steps get room', () => {
  const bs = beats(replays['single|unguarded|K2'], deadline);
  const sch = schedule(bs);
  for (let i = 1; i < sch.length; i++) {
    const step = sch[i].at - sch[i - 1].at;
    assert.ok(step >= 280 && step <= 1300, `step ${i} is ${step} ms`);
  }
  assert.ok(sch.some((x) => x.gapMs > 10000), 'the 15 s claim lapse is in the log');
});
