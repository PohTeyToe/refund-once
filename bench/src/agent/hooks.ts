// Bench hooks. Every process appends what it does to one shared JSONL file, and a
// kill point fires at most once per run: the harness arms it by writing `armed.json`,
// and the first process to reach the matching hook renames that file (rename is atomic,
// so only one process can win).
//   target "self":         log the kill and SIGKILL this process (the one running the step).
//   target "orchestrator": ask the harness to SIGKILL the worker whose step request this
//                          process is serving, wait until it is dead, then carry on.
// The model server (harness/model-server.ts) always asks: the worker is another process, and with it
// gone there is no one left to answer.
// With BENCH_CTRL_DIR unset (the Vercel deploy, the real-model runs) every hook is a no-op.
import { appendFileSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export type KillPoint = 'KM' | 'K1' | 'KP' | 'K2' | 'K3' | 'KR' | 'K4' | 'OLD';
type Armed = { runTag: string; kill: KillPoint; target: 'self' | 'orchestrator' };

const ctrlDir = process.env.BENCH_CTRL_DIR;
const ctrlUrl = process.env.BENCH_CTRL_URL;
const role = process.env.BENCH_ROLE ?? 'local';

export function logEvent(ev: string, data: Record<string, unknown> = {}): void {
  if (!ctrlDir) return;
  const line = JSON.stringify({ t: Date.now(), pid: process.pid, role, ev, ...data });
  appendFileSync(join(ctrlDir, 'events.jsonl'), line + '\n');
}

function armedFor(point: KillPoint): Armed | null {
  if (!ctrlDir) return null;
  try {
    const armed: Armed = JSON.parse(readFileSync(join(ctrlDir, 'armed.json'), 'utf8'));
    return armed.kill === point ? armed : null;
  } catch {
    return null;
  }
}

/** Claims the armed kill point if it matches. Returns it when this process won the rename. */
function claim(point: KillPoint): Armed | null {
  const armed = armedFor(point);
  if (!armed) return null;
  try {
    const fired = join(ctrlDir!, `fired-${armed.runTag}.json`);
    renameSync(join(ctrlDir!, 'armed.json'), fired);
    rmSync(fired); // the rename was the claim; the kill itself is logged in events.jsonl
    return armed;
  } catch {
    return null; // another process won the rename
  }
}

export async function killPoint(point: KillPoint, data: Record<string, unknown> = {}, before?: () => Promise<void>): Promise<void> {
  const armed = claim(point);
  if (!armed) return;
  await before?.();
  if (armed.target === 'orchestrator' || role === 'model') {
    logEvent('kill_requested', { point, runTag: armed.runTag, target: 'orchestrator', ...data });
    await fetch(`${ctrlUrl}/kill-orchestrator?runTag=${encodeURIComponent(armed.runTag)}&point=${point}`, { method: 'POST' }).catch(
      () => undefined,
    );
    if (role === 'model') throw new Error('the worker that asked is dead');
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

/** OLD: have the harness keep a copy of the saved state as it is now. After the kill it puts the copy
 *  back, as a database restored from a backup, or failed over to a replica that was behind, would. */
export async function savePoint(): Promise<void> {
  const armed = armedFor('OLD');
  if (armed) await fetch(`${ctrlUrl}/save-state?runTag=${encodeURIComponent(armed.runTag)}`, { method: 'POST' });
}
