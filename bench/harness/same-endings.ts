// Do the runs in one data folder end the way the published ones did? Exits 1 if a cell ends differently.
//   node harness/same-endings.ts runs/analysis ../data
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type Cell = { config: string; arm: string; point: string; statuses: Record<string, number> };
const [mine, published] = process.argv.slice(2).map((d) => JSON.parse(readFileSync(join(d, 'results.json'), 'utf8')).cells as Cell[]);
let off = 0;
for (const c of mine) {
  const p = published.find((x) => x.config === c.config && x.arm === c.arm && x.point === c.point);
  if (!p) continue;
  const same = Object.keys(c.statuses).every((s) => s in p.statuses);
  if (!same) off++;
  console.log(`${same ? 'same     ' : 'DIFFERENT'} ${c.config} ${c.arm} ${c.point}: ${JSON.stringify(c.statuses)}, published ${JSON.stringify(p.statuses)}`);
}
process.exit(off ? 1 : 0);
