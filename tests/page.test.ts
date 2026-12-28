// What the page says and replays, held against the files in data/. Nothing on it is counted by hand.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CONFIGS, crashCount, CRASHES } from '../src/guards.ts';
import { ACCIDENTS, pageData, SHOWN, total } from '../src/page-data.ts';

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
  assert.deepEqual(page.robots.map((r) => r.name), measured.map((f) => f.label));
});

test('what the page quotes and adds up are the measured runs', () => {
  const sum = (cs: any[], k: string) => cs.reduce((n, c) => n + c[k], 0);
  measured.forEach((f, i) => {
    for (const { id } of SHOWN)
      for (const point of ACCIDENTS) {
        const c = results.cells.find((c: any) => c.config === f.id && c.arm === id && c.point === point);
        assert.deepEqual(page.robots[i].arms[id]?.[point] ?? null, c ? [c.paidTwice, c.refundedOnce, c.runs] : null, `${f.id} ${id} ${point}`);
        assert.equal(!c, !!f.lacks?.includes(id), `${f.id} ${id} ${point}`);
      }
  });
  for (const [key, runs] of Object.entries(page.runs)) {
    const cells = counted.filter((c: any) => `${c.arm}|${c.point}` === key);
    assert.deepEqual([runs.length, runs.filter((n) => n === 2).length], [sum(cells, 'runs'), sum(cells, 'paidTwice')], key);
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

test('the page keeps to its words, and says what is made up, by whom and who came first', () => {
  const html = text('index.html');
  const count = (part: string) => part.replace(/<span (hidden|id="limit").*?<\/span>/gs, ' ').replace(/<script.*?<\/script>|<(\w+) class="unseen".*?<\/\1>|<[^>]+>/gs, ' ').split(/\s+/).filter(Boolean).length;
  const first = count(html.slice(html.indexOf('<main>'), html.indexOf('</section>')));
  assert.ok(first <= 30, `${first} words on the first screen`);
  assert.ok(count(html.slice(html.indexOf('<body>'))) <= 250);
  for (const want of ['the AI’s answers are made up', 'crashes are real', 'Made-up shop, real crashes', 'always asks for the refund again', 'Not affiliated', 'arxiv.org/abs/2608.03836', 'Abdallah Safi']) assert.ok(html.includes(want), want);
});
