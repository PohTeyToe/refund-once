// What the page says and replays, held against the files in data/. Nothing on it is counted by hand.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CONFIGS, crashCount, CRASHES } from '../src/guards.ts';
import { inHundred, pageData, PLAYED, SHOWN, total } from '../src/page-data.ts';

const text = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const json = (f: string) => JSON.parse(text(`data/${f}`));
const results = json('frameworks/results.json');
// The rows the README's tables add up: a crash that only repeats another one is left out.
const counted = results.cells.filter((c: any) => !CONFIGS.find((f) => f.id === c.config)?.repeats?.includes(c.point));
const page = pageData(results, json('frameworks/cases.json'));
const measured = CONFIGS.filter((f) => results.cells.some((c: any) => c.config === f.id));

test('every framework in data/ is on the page', () => {
  assert.deepEqual([...new Set(results.cells.map((c: any) => c.config))].sort(), measured.map((f) => f.id).sort());
  assert.deepEqual(page.heaps.map((h) => h.framework), measured.map((f) => f.label));
});

test('the runs behind the endings and the heaps are the measured ones', () => {
  const sum = (cs: any[], k: string) => cs.reduce((n, c) => n + c[k], 0);
  for (const [arm, points] of Object.entries(PLAYED))
    for (const point of points) {
      const cells = counted.filter((c: any) => c.arm === arm && c.point === point);
      const runs = page.runs[`${arm}|${point}`];
      assert.deepEqual([runs.length, runs.filter((n) => n === 2).length], [sum(cells, 'runs'), sum(cells, 'paidTwice')], `${arm} ${point}`);
    }
  for (const { id } of SHOWN) {
    const cells = counted.filter((c: any) => c.arm === id && c.point !== 'K0');
    const all = total(page.heaps, id);
    assert.deepEqual([all.runs, all.twice], [sum(cells, 'runs'), sum(cells, 'paidTwice')], id);
    if (id === 'order') assert.equal(all.twice, 0);
    const rows = Object.keys(CRASHES).map((point) => crashCount(results.cells, point, id));
    assert.deepEqual([all.runs, all.twice], [sum(rows, 'runs'), sum(rows, 'twice')], `${id}: not what the README's table adds up to`);
  }
});

test('a plain crash with instant answers is told as measured', () => {
  assert.ok(page.instant.length > 0);
  for (const v of page.instant) assert.ok(v.twice > 0 && v.twice <= v.runs, v.framework);
});

test('out of 100 is rounded, and only 0 when it never happened', () => {
  assert.deepEqual([[540, 1100], [240, 960], [1, 1000], [0, 1100]].map(([twice, runs]) => inHundred({ twice, runs })), [49, 25, 1, 0]);
});

// The sentences in src/story.ts explain one ending each. If the data ever disagrees, they have to change.
test('the endings are the ones the sentences explain', () => {
  const most = (key: string, refunds: number) => assert.ok(page.runs[key].filter((r) => r === refunds).length > page.runs[key].length / 2, `${key} mostly isn't ${refunds}`);
  most('unguarded|K2', 2);
  most('key|K2', 1);
  most('key|DUP', 2);
  assert.ok(page.runs['order|DUP'].every((r) => r === 1));
  assert.deepEqual([page.down.never, page.down.forAPerson], [page.down.orders, page.down.orders]);
});

test('the page keeps to its words, and says what is made up, by whom and who came first', () => {
  const html = text('index.html');
  const words = html.slice(html.indexOf('<body>')).replace(/<script.*?<\/script>|<div class="unseen">.*?<\/div>|<[^>]+>/gs, ' ').split(/\s+/).filter(Boolean);
  assert.ok(words.length <= 250, `${words.length} words`);
  for (const want of ['the AI’s answers are made up', 'crashes are real', 'not affiliated', 'arxiv.org/abs/2608.03836', 'Abdallah Safi']) assert.ok(html.includes(want), want);
});
