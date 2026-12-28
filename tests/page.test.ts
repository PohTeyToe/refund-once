// What the page says and replays, held against the files in data/. Nothing on it is counted by hand.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ARMS, CONFIGS } from '../src/guards.ts';
import { pageData, PLAYED } from '../src/page-data.ts';

const text = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const json = (f: string) => JSON.parse(text(`data/${f}`));
const results = json('frameworks/results.json');
const replayed = json('replayed-runs.json');
const page = pageData(results, json('frameworks/cases.json'), replayed);
const measured = CONFIGS.filter((f) => results.cells.some((c: any) => c.config === f.id));

test('every framework in data/ is on the page', () => {
  assert.deepEqual([...new Set(results.cells.map((c: any) => c.config))].sort(), measured.map((f) => f.id).sort());
  assert.deepEqual(page.heaps.map((h) => h.framework), measured.map((f) => f.label));
});

test('the replayed runs are the measured ones: npm run runs brings them up to date', () => {
  for (const [arm, points] of Object.entries(PLAYED))
    for (const point of points) {
      const cells = results.cells.filter((c: any) => c.arm === arm && c.point === point);
      const key = `${arm}|${point}`;
      assert.deepEqual(Object.keys(replayed.cells[key]).sort(), cells.map((c: any) => c.config).sort(), key);
      for (const c of cells) {
        assert.deepEqual(replayed.cells[key][c.config].refunds, c.refunds, `${c.config} ${key}`);
        assert.equal(replayed.cells[key][c.config].goneMs.every((ms: any) => ms > 0), point !== 'DUP', `${c.config} ${key}`);
      }
      assert.equal(page.runs[key].length, cells.reduce((n: number, c: any) => n + c.runs, 0), key);
    }
});

test('the heaps add up to every run that paid twice', () => {
  for (const { id } of ARMS) {
    const cells = results.cells.filter((c: any) => c.arm === id);
    const heap = page.heaps.reduce((n, h) => n + (h.arms[id]?.twice ?? 0), 0);
    assert.equal(heap, cells.reduce((n: number, c: any) => n + c.paidTwice, 0), id);
    if (id === 'order') assert.equal(heap, 0);
  }
});

// The sentences in src/story.ts explain one ending each. If the data ever disagrees, they have to change.
test('the endings are the ones the sentences explain', () => {
  const most = (key: string, refunds: number) => assert.ok(page.runs[key].filter((r) => r.refunds === refunds).length > page.runs[key].length / 2, `${key} mostly isn't ${refunds}`);
  for (const p of ['KP', 'K2']) most(`unguarded|${p}`, 2);
  most('unguarded|K1', 1);
  most('key|K2', 1);
  for (const p of ['OLD', 'DUP']) most(`key|${p}`, 2);
  for (const p of PLAYED.order) assert.ok(page.runs[`order|${p}`].every((r) => r.refunds === 1), p);
  const { key, order } = page.cases['expired-key'];
  assert.deepEqual([key.twice, order.once], [key.orders, order.orders]);
  const down = page.cases['service-stays-down'].order;
  assert.deepEqual([down.never, down.forAPerson], [down.orders, down.orders]);
});

test('the page keeps to its words, and says what is made up, by whom and who came first', () => {
  const html = text('index.html');
  const words = html.slice(html.indexOf('<body>')).replace(/<script.*?<\/script>|<div class="unseen">.*?<\/div>|<[^>]+>/gs, ' ').split(/\s+/).filter(Boolean);
  assert.ok(words.length <= 250, `${words.length} words`);
  for (const want of ['made up', 'crashes are real', 'not affiliated', 'arxiv.org/abs/2608.03836', 'Abdallah Safi']) assert.ok(html.includes(want), want);
});
