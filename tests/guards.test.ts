// The README's two guard tables and the numbers in its text are rebuilt here from data/frameworks/.
// When a row is out of date the failure prints the row it should be.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const text = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const readme = text('README.md');
const results = JSON.parse(text('data/frameworks/results.json'));
const { cases } = JSON.parse(text('data/frameworks/cases.json'));
const ARMS = ['unguarded', 'key', 'guarded', 'order'];
const CONFIGS = { single: 'Mastra', langgraph: 'LangGraph', temporal: 'Temporal' };

// The page and the README name the kill points in the same words.
const CRASHES = Object.fromEntries(
  [...text('src/Guards.tsx').matchAll(/^  (K\w|OLD|DUP): (["'])(.*)\2,$/gm)].map((m) => [m[1], m[3]]),
);

const sum = (cs: any[], k: string) => cs.reduce((n, c) => n + c[k], 0);
const cellsOf = (point: string, arm: string) => results.cells.filter((c: any) => c.point === point && c.arm === arm);
const count = (runs: number, twice: number, once: number, split = '') => (twice ? `**${twice}/${runs} twice**${split}` : `${once}/${runs} once`);

const crashRow = (point: string) =>
  `| ${CRASHES[point]} | ${ARMS.map((arm) => {
    const cs = cellsOf(point, arm);
    const [runs, twice] = [sum(cs, 'runs'), sum(cs, 'paidTwice')];
    const each = Object.entries(CONFIGS).map(([id, name]) => `${name} ${cs.find((c: any) => c.config === id).paidTwice}`);
    return count(runs, twice, sum(cs, 'refundedOnce'), twice && twice < runs ? ` (${each.join(', ')})` : '');
  }).join(' | ')} |`;
const caseRow = (c: any) => `| ${c.what} | ${ARMS.map((arm) => count(c.arms[arm].orders, c.arms[arm].twice, c.arms[arm].once)).join(' | ')} |`;

for (const point of Object.keys(CRASHES)) test(`README row for ${point} matches the runs`, () => assert.ok(readme.includes(crashRow(point)), crashRow(point)));
for (const c of cases) test(`README row for ${c.id} matches the cases`, () => assert.ok(readme.includes(caseRow(c)), caseRow(c)));

test('the README quotes the reply and LangGraph counts as measured', () => {
  const of = (stack: string) => results.variants.find((v: any) => v.stack.includes(stack));
  const kr = results.cells.filter((c: any) => c.point === 'KR');
  const ratio = (v: any) => `${v.paidTwice} of ${v.runs}`;
  for (const want of [
    `${sum(kr, 'toldTwice')} of ${sum(kr, 'runs')}`,
    ratio(of('key-variant-instant-async')),
    ratio(of('key-variant-instant-sync')),
    ratio(of('order-variant-instant-async')),
  ])
    assert.ok(readme.includes(want), want);
});

test('every run finished, and every kill fired', () => {
  for (const c of [...results.cells, ...results.variants]) {
    assert.equal(c.finished, c.runs, `${c.config} ${c.arm} ${c.point}`);
    if (c.point !== 'K0' && c.point !== 'DUP') assert.equal(c.killFired, c.runs, `${c.config} ${c.arm} ${c.point}`);
  }
});

test('the order key refunded every order exactly once', () => {
  for (const c of [...results.cells, ...results.variants].filter((c: any) => c.arm === 'order')) assert.equal(c.refundedOnce, c.runs, `${c.config} ${c.point}`);
  for (const c of cases) assert.equal(c.arms.order.once, c.arms.order.orders, c.id);
});
