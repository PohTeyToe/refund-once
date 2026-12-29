// The page counts from data/frameworks/runs.json. Every count has to be the one in the full results.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cells, COMPARED, COMPARED_RUNS, FRAMEWORKS, HARMLESS, pick, RUNS, SITUATIONS, tally, why, type Arm, type Point } from '../src/model.ts';

const { cells: results, variants, meta } = JSON.parse(readFileSync(new URL('../data/frameworks/results.json', import.meta.url), 'utf8'));

test('every cell has the runs, refunds, replies and crashes of the full results', () => {
  assert.equal(RUNS.length, meta.totalRuns);
  for (const c of results) {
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

test('the marks of a run are all of its recorded steps', () => {
  for (const r of RUNS) {
    const drawn = cells(r), where = `${r.config} ${r.arm} ${r.point} ${r.n}`;
    assert.deepEqual(drawn.map((c) => `${c.step} ${c.t}`).sort(), r.steps.filter((s) => s.step !== 'done').map((s) => `${s.step} ${s.t}`).sort(), where);
    assert.equal(drawn.some((c) => c.step === 'paid' && c.second), r.paid > r.owed, where);
  }
});

test('every framework ends the same way in a situation, so one run stands for its lane', () => {
  for (const { id } of SITUATIONS)
    for (const arm of ['unguarded', 'key', 'order'] as Arm[])
      assert.equal(new Set(FRAMEWORKS.flatMap((f) => pick(f.id, arm, id).map((r) => r.paid > r.owed))).size, 1, `${id} ${arm}`);
});

test('the scoreboard says what the runs say', () => {
  for (const { id } of SITUATIONS) for (const arm of ['unguarded', 'key', 'order'] as Arm[]) { const t = tally(pick('all', arm, id)); assert.ok(t.twice === 0 || t.twice === t.runs, `${id} ${arm}`); }
  const twice = (arm: Arm, point: Point) => tally(pick('all', arm, point)).twice;
  assert.equal(tally(pick('all', 'order')).twice, 0);
  for (const arm of ['unguarded', 'key', 'order'] as Arm[]) for (const p of HARMLESS) assert.equal(twice(arm, p), 0, `${arm} ${p}`);
  assert.deepEqual(SITUATIONS.map((s) => s.id).filter((p) => !HARMLESS.includes(p)).sort(), ['DUP', 'K2', 'KP', 'OLD']);
  for (const p of ['K2', 'KP', 'OLD', 'DUP'] as Point[]) assert.ok(twice('unguarded', p) > 0, p);
  assert.deepEqual((['K2', 'KP', 'OLD', 'DUP'] as Point[]).map((p) => twice('key', p) > 0), [false, false, true, true]);
});

test('the money bars compare the same refunds', () => {
  assert.deepEqual(COMPARED.map((f) => f.id), FRAMEWORKS.map((f) => f.id).filter((f) => f !== 'crewai'));
  const what = (arm: Arm) => COMPARED_RUNS(arm).map((r) => `${r.config} ${r.point} ${r.owed}`).sort();
  for (const [arm, extra] of [['unguarded', 30672], ['key', 15336], ['order', 0]] as [Arm, number][]) {
    const t = tally(COMPARED_RUNS(arm));
    assert.deepEqual([t.runs, (t.paid - t.owed) / 100], [960, extra], arm);
    assert.deepEqual(what(arm), what('order'), arm);
  }
});

test('the note under the scoreboard names the frameworks where one ID per request paid twice after a plain crash', () => {
  const twice = variants.filter((v: any) => v.arm === 'key' && v.paidTwice > 0);
  assert.deepEqual(twice.map((v: any) => [v.stack, v.point]), [['ai-sdk-key-variant-instant', 'K2'], ['langgraph-key-variant-instant-async', 'K2']]);
});
