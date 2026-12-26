// Guards the published data. analyze.ts replaces a data folder only when the new runs cover it:
// the same Mastra release, every cell and variant already there, and at least as many runs in
// each. A three-run smoke test pointed at ../data stops here, before anything is written.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Counted = { config: string; arm: string; point: string; runs: number };
type Results = { meta: { core?: string | null }; cells: Counted[]; variants?: (Counted & { stack: string })[] };

// The first set was recorded before the harness logged the release it ran on.
const FIRST_RELEASE = '1.89.0';

export function whyNotReplace(outDir: string, next: Results): string | null {
  const file = join(outDir, 'results.json');
  if (!existsSync(file)) return null;
  const old = JSON.parse(readFileSync(file, 'utf8')) as Results;
  const [was, now] = [old.meta.core ?? FIRST_RELEASE, next.meta.core ?? FIRST_RELEASE];
  if (was !== now) return `${file} holds runs on @mastra/core ${was}; these are on ${now}`;
  const count = (r: Results) =>
    new Map([
      ...r.cells.map((c) => [`${c.config} ${c.arm} ${c.point}`, c.runs] as const),
      ...(r.variants ?? []).map((v) => [v.stack, v.runs] as const),
    ]);
  const have = count(next);
  const short = [...count(old)].filter(([k, n]) => (have.get(k) ?? 0) < n).map(([k, n]) => `${k}: ${have.get(k) ?? 0} of ${n}`);
  return short.length ? `${file} has more runs than this set (${short.slice(0, 4).join('; ')}${short.length > 4 ? '; ...' : ''})` : null;
}
