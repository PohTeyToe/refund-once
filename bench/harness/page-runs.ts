// What the page shows of each run on the seven frameworks: what was owed and paid, and every step that
// matters with its time, boiled down from the raw logs. Node builtins only:
//   mkdir raw && tar -xzf data/frameworks/raw.tar.gz -C raw --strip-components 1
//   node bench/harness/page-runs.ts raw data/frameworks/runs.json
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [raw, out] = process.argv.slice(2);
export const STEPS = ['paid', 'refused', 'crash', 'restored', 'up', 'found', 'reply', 'again', 'done'] as const;
const CONFIGS = ['single', 'langgraph', 'temporal', 'crewai', 'pydantic-ai', 'openai-agents', 'ai-sdk'];
const ARMS = ['unguarded', 'key', 'guarded', 'order'];
const POINTS = ['K2', 'KP', 'OLD', 'DUP', 'KM', 'K1', 'K3', 'KR', 'K0'];

const lines = (f: string): any[] => readFileSync(f, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const rows: unknown[] = [];

for (const config of CONFIGS)
  for (const arm of ARMS)
    for (const point of POINTS) {
      const dir = readdirSync(raw).find((d) => d === `${config}-${arm}-${point}`);
      if (!dir) continue;
      const read = (f: string) => lines(join(raw, dir, `${f}.jsonl`)).sort((a, b) => a.t - b.t);
      const [events, payments, replies] = [read('events'), read('payments'), read('replies')];
      for (const r of lines(join(raw, dir, 'runs.jsonl')).sort((a, b) => a.i - b.i)) {
        const mine = <T extends { t: number }>(xs: T[]) => xs.filter((x) => x.t >= r.t0 && x.t <= r.tEnd);
        const steps: [number, number][] = [];
        const add = (t: number, step: (typeof STEPS)[number]) => steps.push([t - r.t0, STEPS.indexOf(step)]);
        for (const p of mine(payments)) add(p.t, p.outcome === 'paid' ? 'paid' : 'refused');
        for (const e of mine(events)) {
          if (e.ev === 'kill') add(e.t, 'crash');
          if (e.ev === 'state_restored') add(e.t, 'restored');
          if (e.ev === 'proc_ready') add(e.t, 'up');
          if (e.ev === 'guard_reuse' || e.ev === 'guard_reconciled') add(e.t, 'found');
        }
        const said = mine(replies);
        for (const m of said) add(m.t, 'reply');
        // The second message isn't logged itself. This is when the agent starts on it.
        if (point === 'DUP') {
          const looks = mine(events).filter((e) => e.ev === 'model_step' && e.decision === 'lookup_order');
          if (looks.length !== 2) throw new Error(`${r.runTag}: ${looks.length} messages`);
          add(looks[1].t, 'again');
        }
        steps.push([Math.round(r.secondsToFinish * 1000), STEPS.indexOf('done')]);
        steps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        if (steps.filter((s) => s[1] === 0).length !== r.refunds) throw new Error(`${r.runTag}: payments don't add up`);
        if (said.length !== r.replies) throw new Error(`${r.runTag}: replies don't add up`);
        rows.push([CONFIGS.indexOf(config), ARMS.indexOf(arm), POINTS.indexOf(point), r.i, Number(r.orderId.slice(2)), r.amountCents, steps.flat()]);
      }
    }

writeFileSync(out, JSON.stringify({ configs: CONFIGS, arms: ARMS, points: POINTS, steps: STEPS, runs: rows }).replaceAll('],[', '],\n['));
console.log(`${rows.length} runs`);
