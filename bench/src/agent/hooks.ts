// Bench hooks. Every process appends what it does to one shared JSONL file, and a
// kill point fires at most once per run: the harness arms it by writing `armed.json`,
// and the first process to reach the matching hook renames that file (rename is atomic,
// so only one process can win).
//   target "self":         log the kill and SIGKILL this process (the one running the step).
//   target "orchestrator": ask the harness to SIGKILL the worker whose step request this
//                          process is serving, wait until it is dead, then carry on.
// With BENCH_CTRL_DIR unset (the Vercel deploy, the real-model runs) every hook is a no-op.
import { appendFileSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export type KillPoint = 'KM' | 'K1' | 'K2' | 'K3' | 'K4';
type Armed = { runTag: string; kill: KillPoint; target: 'self' | 'orchestrator' };

const ctrlDir = process.env.BENCH_CTRL_DIR;
const ctrlUrl = process.env.BENCH_CTRL_URL;
const role = process.env.BENCH_ROLE ?? 'local';

export function logEvent(ev: string, data: Record<string, unknown> = {}): void {
  if (!ctrlDir) return;
  const line = JSON.stringify({ t: Date.now(), pid: process.pid, role, ev, ...data });
  appendFileSync(join(ctrlDir, 'events.jsonl'), line + '\n');
}

/** Claims the armed kill point if it matches. Returns it when this process won the rename. */
function claim(point: KillPoint): Armed | null {
  if (!ctrlDir) return null;
  let armed: Armed;
  try {
    armed = JSON.parse(readFileSync(join(ctrlDir, 'armed.json'), 'utf8'));
  } catch {
    return null;
  }
  if (armed.kill !== point) return null;
  try {
    const fired = join(ctrlDir, `fired-${armed.runTag}.json`);
    renameSync(join(ctrlDir, 'armed.json'), fired);
    rmSync(fired); // the rename was the claim; the kill itself is logged in events.jsonl
    return armed;
  } catch {
    return null; // another process won the rename
  }
}

export async function killPoint(point: KillPoint, data: Record<string, unknown> = {}): Promise<void> {
  const armed = claim(point);
  if (!armed) return;
  if (armed.target === 'orchestrator') {
    logEvent('kill_requested', { point, runTag: armed.runTag, target: 'orchestrator', ...data });
    await fetch(`${ctrlUrl}/kill-orchestrator?runTag=${encodeURIComponent(armed.runTag)}&point=${point}`, { method: 'POST' }).catch(
      () => undefined,
    );
    return;
  }
  logEvent('kill', { point, runTag: armed.runTag, target: 'self', ...data });
  process.kill(process.pid, 'SIGKILL');
}

/** K4 does not kill. It asks the harness to make the API answer 503 for 150 ms. */
export async function blipPoint(data: Record<string, unknown> = {}): Promise<void> {
  const armed = claim('K4');
  if (!armed) return;
  logEvent('blip_requested', { point: 'K4', runTag: armed.runTag, ...data });
  await fetch(`${ctrlUrl}/blip`, { method: 'POST' }).catch(() => undefined);
}
