// Prints the README's guard tables from a data folder. Node builtins only:
//   node bench/harness/tables.ts data/frameworks
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { caseTable, crashTable } from '../../src/guards.ts';

const dir = process.argv[2] ?? 'data/frameworks';
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const { meta, cells, variants } = read('results.json');
console.log(`Packages: ${Object.entries(meta.packages).map(([k, v]) => `${k} ${v}`).join(', ')}\n\nMachines: ${meta.machines.join('; ')}. Highest load during a run: ${Math.max(...cells.map((c: any) => c.loadMax))}.\n`);
console.log(crashTable(cells).join('\n'));
console.log(`\n${caseTable(read('cases.json').cases).join('\n')}\n`);
for (const v of variants) console.log(`- ${v.stack}: ${v.paidTwice} of ${v.runs} refunded twice`);
