// The README's bench steps once crashed on a small set and overwrote the published results with it.
// These run the real analyzer on one recorded stack and hold it to: a small set works on its own, and
// never replaces a bigger one or another release's.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { whyNotReplace } from '../harness/publish';

const bench = fileURLToPath(new URL('..', import.meta.url));
const data = join(bench, '..', 'data');
const tmp = mkdtempSync(join(tmpdir(), 'refund-once-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const runs = join(tmp, 'runs');
mkdirSync(runs);
cpSync(join(data, 'raw', 'split-unguarded-K0K2W'), join(runs, 'split-unguarded-K0K2W'), { recursive: true });
const analyze = (out: string, from = runs) =>
  spawnSync(process.execPath, ['--import', 'tsx', 'harness/analyze.ts', from, out], { cwd: bench, encoding: 'utf8' });

test('a small set is analyzed on its own', () => {
  const out = join(tmp, 'analysis');
  const r = analyze(out);
  assert.equal(r.status, 0, r.stderr);
  const results = JSON.parse(readFileSync(join(out, 'results.json'), 'utf8'));
  assert.deepEqual(results.cells.map((c: any) => [c.point, c.runs]), [['K0', 3], ['K2W', 20]]);
  assert.ok(existsSync(join(out, 'timelines.json')));
});

test('a small set never touches the published data', () => {
  const out = join(tmp, 'published');
  mkdirSync(out);
  for (const f of ['results.json', 'headline.json', 'timelines.json']) cpSync(join(data, f), join(out, f));
  const read = () => readdirSync(out).map((f) => [f, readFileSync(join(out, f), 'utf8')]);
  const before = read();
  const r = analyze(out);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Nothing written/);
  assert.deepEqual(read(), before);
});

test('a full set can replace its own release, not another', () => {
  const published = JSON.parse(readFileSync(join(data, 'results.json'), 'utf8'));
  assert.equal(whyNotReplace(data, published), null);
  assert.match(whyNotReplace(data, { ...published, meta: { core: '1.91.0' } })!, /1\.89\.0; these are on 1\.91\.0/);
});

test('no runs at all is a plain message, not a crash', () => {
  const r = analyze(join(tmp, 'none'), join(tmp, 'missing'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /^No finished runs/);
});
