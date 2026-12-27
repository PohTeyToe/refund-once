// Picks the real runs behind the page's opening scene, from data/frameworks: for each framework, guard and
// moment of the crash, the first run with the cell's most common number of refunds. Node builtins only:
//   mkdir raw && tar xzf data/frameworks/raw.tar.gz -C raw
//   node bench/harness/first-moment.ts data raw/raw
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dataDir = 'data', rawDir = 'raw/raw'] = process.argv.slice(2);
type Rec = Record<string, any>;
const json = (f: string) => JSON.parse(readFileSync(join(dataDir, f), 'utf8'));
const jsonl = (f: string): Rec[] => readFileSync(join(rawDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

const results = json('frameworks/results.json');
const orders: Rec[] = json('orders.json').orders;
const FRAMEWORKS = [
  { id: 'langgraph', label: 'LangGraph.js', version: results.meta.packages['@langchain/langgraph'] },
  { id: 'temporal', label: 'Temporal', version: results.meta.packages['@temporalio/worker'] },
  { id: 'single', label: 'Mastra', version: results.meta.packages['@mastra/core'] },
];

const counts: Record<string, unknown> = {};
const runs: Record<string, unknown> = {};
for (const arm of ['unguarded', 'order']) {
  for (const point of ['K0', 'KM', 'K1', 'KP', 'K2', 'K3']) {
    const cells: Rec[] = results.cells.filter((c: Rec) => c.arm === arm && c.point === point && FRAMEWORKS.some((f) => f.id === c.config));
    const sum = (k: string) => cells.reduce((n, c) => n + c[k], 0);
    counts[`${arm}|${point}`] = { runs: sum('runs'), twice: sum('paidTwice'), once: sum('refundedOnce') };
    for (const { id } of FRAMEWORKS) {
      const stack = `${id}-${arm}-${point}`;
      const all = jsonl(`${stack}/runs.jsonl`).sort((a, b) => a.i - b.i);
      const often = (n: number) => all.filter((r) => r.refunds === n).length;
      const common = [...new Set(all.map((r) => r.refunds as number))].sort((a, b) => often(b) - often(a))[0];
      const run = all.find((r) => r.refunds === common)!;
      const inRun = (e: Rec) => e.t >= run.t0 && e.t <= run.tEnd;
      const events = jsonl(`${stack}/events.jsonl`).filter(inRun);
      const kill = events.find((e) => e.ev === 'kill');
      const back = kill && events.find((e) => e.t > kill.t && e.role !== 'harness');
      // The bench's fresh orders repeat the six in orders.json (bench/src/agent/store.ts, orderById).
      const order = orders[Number(run.orderId.slice(2)) % orders.length];
      runs[`${id}|${arm}|${point}`] = {
        runTag: run.runTag,
        orderId: run.orderId,
        customer: order.customer,
        amountCents: run.amountCents,
        refunds: run.refunds,
        paidMs: jsonl(`${stack}/payments.jsonl`).filter((p) => inRun(p) && p.outcome === 'paid').map((p) => p.t - run.t0),
        killMs: kill ? kill.t - run.t0 : null,
        backMs: back ? back.t - run.t0 : null,
      };
    }
  }
}
writeFileSync(join(dataDir, 'first-moment.json'), JSON.stringify({ source: 'bench/harness/first-moment.ts over data/frameworks', frameworks: FRAMEWORKS, counts, runs }, null, 1) + '\n');
