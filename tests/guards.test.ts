// The README's two guard tables and the numbers in its text are rebuilt here from data/frameworks/.
// When a row is out of date the failure prints the row it should be.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { caseTable, crashTable } from '../src/guards.ts';

const text = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const readme = text('README.md');
const { cells, variants } = JSON.parse(text('data/frameworks/results.json'));
// Runs that start with the payment service down for a while. No kill in them, and the guard may give up.
const isDown = (c: any) => c.point.startsWith('DOWN');
const { cases } = JSON.parse(text('data/frameworks/cases.json'));

for (const row of [...crashTable(cells), ...caseTable(cases)]) test(`README has: ${row.slice(2, 60)}`, () => assert.ok(readme.includes(row), row));

test('the README quotes the reply and LangGraph counts as measured', () => {
  const kr = cells.filter((c: any) => c.point === 'KR');
  const sum = (k: string) => kr.reduce((n: number, c: any) => n + c[k], 0);
  const twice = (stack: string) => variants.filter((v: any) => v.stack.includes(stack)).map((v: any) => `${v.paidTwice} of ${v.runs}`)[0];
  for (const want of [`${sum('toldTwice')} of ${sum('runs')}`, twice('key-variant-instant-async'), twice('key-variant-instant-sync'), twice('order-variant-instant-async')])
    assert.ok(readme.includes(want), want);
});

test('every run finished, and every kill fired', () => {
  for (const c of [...cells, ...variants].filter((c: any) => !isDown(c))) {
    assert.equal(c.finished, c.runs, `${c.config} ${c.arm} ${c.point}`);
    if (c.point !== 'K0' && c.point !== 'DUP') assert.equal(c.killFired, c.runs, `${c.config} ${c.arm} ${c.point}`);
  }
});

test('the order key refunded every order exactly once, or left it for a person', () => {
  for (const c of [...cells, ...variants].filter((c: any) => c.arm === 'order'))
    if (isDown(c)) assert.equal(c.paidTwice, 0, `${c.config} ${c.point}`);
    else assert.equal(c.refundedOnce, c.runs, `${c.config} ${c.point}`);
  for (const { id, arms } of cases) {
    const { orders, once, never, forAPerson } = arms.order;
    if (id === 'service-stays-down') assert.deepEqual([never, forAPerson], [orders, orders], id);
    else assert.equal(once, orders, id);
  }
});
