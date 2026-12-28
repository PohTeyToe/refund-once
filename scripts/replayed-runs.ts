// The page replays logged runs. This takes what it needs of them out of data/frameworks/raw.tar.gz: for each
// framework, guard and failure on the page, how often every run paid and how long the agent was gone.
// Run it again when data/frameworks changes; tests/page.test.ts fails until then.
//   npm run runs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONFIGS } from '../src/guards.ts';
import { PLAYED, type Replayed } from '../src/page-data.ts';

const raw = mkdtempSync(join(tmpdir(), 'refund-once-'));
execFileSync('tar', ['xzf', 'data/frameworks/raw.tar.gz', '-C', raw]);
const jsonl = (f: string): Record<string, any>[] => readFileSync(join(raw, 'raw', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

const cells: Replayed = {};
for (const [arm, points] of Object.entries(PLAYED)) {
  for (const point of points) {
    for (const { id } of CONFIGS) {
      const stack = `${id}-${arm}-${point}`;
      if (!existsSync(join(raw, 'raw', stack))) continue;
      const events = jsonl(`${stack}/events.jsonl`);
      const runs = jsonl(`${stack}/runs.jsonl`).sort((a, b) => a.i - b.i);
      const goneMs = runs.map((r) => {
        const own = events.filter((e) => e.t >= r.t0 && e.t <= r.tEnd);
        const kill = own.find((e) => e.ev === 'kill');
        const back = kill && own.find((e) => e.t > kill.t && e.role !== 'harness');
        return back ? back.t - kill!.t : null;
      });
      (cells[`${arm}|${point}`] ??= {})[id] = { refunds: runs.map((r) => r.refunds), goneMs };
    }
  }
}
rmSync(raw, { recursive: true });
writeFileSync('data/replayed-runs.json', JSON.stringify({ source: 'scripts/replayed-runs.ts over data/frameworks/raw.tar.gz', cells }) + '\n');
