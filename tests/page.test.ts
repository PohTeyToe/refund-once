// What the page says and replays, held against the files in data/. Nothing on it is counted by hand.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CONFIGS } from '../src/guards.ts';
import { pageData, PLAYED, SHOWN } from '../src/page-data.ts';

const text = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const json = (f: string) => JSON.parse(text(`data/${f}`));
const results = json('frameworks/results.json');
const page = pageData(results, json('frameworks/cases.json'));
const measured = CONFIGS.filter((f) => results.cells.some((c: any) => c.config === f.id));

test('every framework in data/ is on the page', () => {
  assert.deepEqual([...new Set(results.cells.map((c: any) => c.config))].sort(), measured.map((f) => f.id).sort());
  assert.deepEqual(page.heaps.map((h) => h.framework), measured.map((f) => f.label));
});

test('the replayed runs and the heaps are the measured ones', () => {
  const sum = (cs: any[], k: string) => cs.reduce((n, c) => n + c[k], 0);
  for (const [arm, points] of Object.entries(PLAYED))
    for (const point of points) {
      const cells = results.cells.filter((c: any) => c.arm === arm && c.point === point);
      const runs = page.runs[`${arm}|${point}`];
      assert.deepEqual([runs.length, runs.filter((n) => n === 2).length], [sum(cells, 'runs'), sum(cells, 'paidTwice')], `${arm} ${point}`);
    }
  for (const { id } of SHOWN) {
    const cells = results.cells.filter((c: any) => c.arm === id && c.point !== 'K0');
    const tallies = page.heaps.map((h) => h.arms[id]).filter((t) => t !== null);
    assert.deepEqual([sum(tallies, 'runs'), sum(tallies, 'twice')], [sum(cells, 'runs'), sum(cells, 'paidTwice')], id);
    if (id === 'order') assert.equal(sum(tallies, 'twice'), 0);
  }
});

test('all frameworks did the same, as the page says', () => {
  for (const { id } of SHOWN) assert.equal(new Set(page.heaps.map((h) => h.arms[id]).filter((t) => t !== null).map((t) => t.twice / t.runs)).size, 1, id);
});

// The sentences in src/story.ts explain one ending each. If the data ever disagrees, they have to change.
test('the endings are the ones the sentences explain', () => {
  const most = (key: string, refunds: number) => assert.ok(page.runs[key].filter((r) => r === refunds).length > page.runs[key].length / 2, `${key} mostly isn't ${refunds}`);
  for (const p of ['KP', 'K2']) most(`unguarded|${p}`, 2);
  most('unguarded|K1', 1);
  most('key|K2', 1);
  for (const p of ['OLD', 'DUP']) most(`key|${p}`, 2);
  for (const p of PLAYED.order) assert.ok(page.runs[`order|${p}`].every((r) => r === 1), p);
  const { key, order } = page.cases['expired-key'];
  assert.deepEqual([key.twice, order.once], [key.orders, order.orders]);
  const down = page.cases['service-stays-down'].order;
  assert.deepEqual([down.never, down.forAPerson], [down.orders, down.orders]);
});

test('the page keeps to its words, and says what is made up, by whom and who came first', () => {
  const html = text('index.html');
  const words = html.slice(html.indexOf('<body>')).replace(/<script.*?<\/script>|<div class="unseen">.*?<\/div>|<[^>]+>/gs, ' ').split(/\s+/).filter(Boolean);
  assert.ok(words.length <= 250, `${words.length} words`);
  for (const want of ['the model’s answers are made up', 'crashes are real', 'not affiliated', 'arxiv.org/abs/2608.03836', 'Abdallah Safi']) assert.ok(html.includes(want), want);
});
