// Node can't load .tsx, so these take the button rules out of Hero.tsx and run them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const hero = readFileSync(new URL('../src/Hero.tsx', import.meta.url), 'utf8');
const rule = (found: RegExp, ...args: string[]) => {
  const code = found.exec(hero)?.[1];
  assert.ok(code, `Hero.tsx still has ${found}`);
  return new Function(...args, `return (${code});`);
};
const failPressed = rule(/aria-pressed=\{(who === w[^}]*)\}/, 'w', 'who', 'point');
const boltDisabled = rule(/disabled: (config[^\n]*),\n/, 'config', 'who', 's');
const noKill = rule(/choose\((\{ point: 'K0'[^}]*\})\)/)();

const OPTIONS = ['api', 'worker', 'blip'];
for (const who of OPTIONS) {
  const after = { who, point: 'K2', ...noKill };
  test(`${who}, then No kill: no "What fails" option looks chosen`, () => {
    assert.deepEqual(OPTIONS.filter((w) => failPressed(w, who, 'K2')), [who]);
    assert.deepEqual(OPTIONS.filter((w) => failPressed(w, after.who, after.point)), []);
  });
  test(`${who}, then No kill: every bolt can be clicked`, () => {
    assert.deepEqual(['K1', 'K2', 'K3'].filter((id) => boltDisabled('split', after.who, { id })), []);
  });
}
