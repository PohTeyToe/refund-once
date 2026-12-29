// The page counts from data/frameworks/runs.json. Every count has to be the one in the full results.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { FRAMEWORKS, pick, RUNS, SITUATIONS, tally, verdict, why, type Arm, type Point } from '../src/model.ts';

const { cells, meta } = JSON.parse(readFileSync(new URL('../data/frameworks/results.json', import.meta.url), 'utf8'));

test('every cell has the runs, refunds, replies and recovery times of the full results', () => {
  assert.equal(RUNS.length, meta.totalRuns);
  for (const c of cells) {
    const runs = pick(c.config, c.arm, c.point), where = `${c.config} ${c.arm} ${c.point}`;
    assert.equal(runs.length, c.runs, where);
    assert.equal(tally(runs).twice, c.paidTwice, where);
    assert.deepEqual(runs.map((r) => r.paid / r.owed), c.refunds, where);
    assert.deepEqual(runs.map((r) => r.steps.filter((s) => s.step === 'reply').length), c.replies, where);
    assert.equal(runs.filter((r) => r.steps.some((s) => s.step === 'crash')).length, c.killFired, where);
  }
});

test('every run is told in order and ends finished', () => {
  for (const r of RUNS) {
    assert.ok(r.steps.every((s, i) => s.t > 0 && (i === 0 || s.t >= r.steps[i - 1].t)), `${r.config} ${r.arm} ${r.point} ${r.n}`);
    assert.equal(r.steps.at(-1)!.step, 'done');
  }
});

test('the reason under a run fits how it ended', () => {
  for (const { id } of SITUATIONS)
    for (const arm of ['unguarded', 'key', 'guarded', 'order'] as Arm[]) {
      const twice = tally(pick('all', arm, id as Point)).twice > 0;
      assert.equal(/again\.$|twice\.$/.test(why(id, arm)) && id !== 'KR' && !/isn’t sent again/.test(why(id, arm)), twice, `${id} ${arm}`);
    }
});

test('the answer under the question is the measured one', () => {
  assert.match(verdict('all'), /all seven frameworks paid twice in 560 of 1,120 tests\. With an order key, never\./);
  for (const f of FRAMEWORKS) assert.match(verdict(f.id), /paid twice in 80 of 160 tests\. With an order key, never\./);
});
