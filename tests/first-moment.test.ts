import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const data = JSON.parse(read('data/first-moment.json'));
const results = JSON.parse(read('data/frameworks/results.json'));

test('every replayed run ends the way its count says', () => {
  assert.equal(Object.keys(data.runs).length, 36);
  for (const [key, run] of Object.entries<any>(data.runs)) {
    const [, arm, point] = key.split('|');
    const c = data.counts[`${arm}|${point}`];
    assert.equal(run.paidMs.length, run.refunds, key);
    assert.equal(run.refunds === 2 ? c.twice : c.once, c.runs, `${key} is not what all runs did`);
    assert.equal(run.killMs === null, point === 'K0', key);
  }
});

test('the counts are the published ones', () => {
  for (const [key, c] of Object.entries<any>(data.counts)) {
    const [arm, point] = key.split('|');
    const cells = results.cells.filter((x: any) => x.arm === arm && x.point === point);
    assert.equal(c.runs, cells.reduce((n: number, x: any) => n + x.runs, 0), key);
    assert.equal(c.twice, cells.reduce((n: number, x: any) => n + x.paidTwice, 0), key);
  }
});

test('the name and amount on the wall are the runs’ own', () => {
  for (const run of Object.values<any>(data.runs)) assert.deepEqual([run.customer, run.amountCents], ['cus_ada', 3200]);
  assert.match(read('first.html'), /Refund Ada<\/span> <span>\$32/);
});
