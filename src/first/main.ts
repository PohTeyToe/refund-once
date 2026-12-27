import data from '../../data/first-moment.json';
import { createScene, reduced, sleep } from './scene';

// One agent, one trapdoor. Where the agent is when the visitor opens it decides which of the bench's
// kill points this was, and the logged run for that point decides how it ends.
type Point = 'K0' | 'KM' | 'K1' | 'KP' | 'K2' | 'K3';
type Arm = 'unguarded' | 'order';
type Run = { runTag: string; amountCents: number; refunds: number; killMs: number | null; backMs: number | null };

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const root = $('drop');
const lever = $<HTMLButtonElement>('lever');
const scene = createScene(root, lever);
const runs = data.runs as Record<string, Run>;
const counts = data.counts as Record<string, { runs: number; twice: number; once: number }>;

let arm: Arm = 'unguarded';
let turn = 0; // how many rounds so far: the first waits for the visitor, and each one replays the next framework
let take = 0; // bumped to stop whatever the agent is doing
let point: Point = 'KM';
let again = false; // same guard as last time: now the visitor can also be too late
let armed = false;
let pull: (() => void) | null = null;
let byKey = false;

const say = (head: string, sub: string) => {
  if ($('head').textContent !== head) $('head').textContent = head;
  $('sub').textContent = sub;
};

class Stopped extends Error {}
/** Everything the agent does goes through this, so a crash can cut it off between any two moments. */
const agentDo = async (id: number, p: Promise<unknown>) => {
  await p;
  if (id !== take) throw new Stopped();
};

async function work(id: number, paysThisTime: boolean, first: boolean, settled = () => {}) {
  const step = (p: Promise<unknown>) => agentDo(id, p);
  const at = (p: Point) => first && (point = p);
  // On arrival the agent is already at it, so even a quick visitor drops it with money on the way.
  if (!first) await step(scene.readBox());
  else if (turn > 1) await step(scene.read());
  if (scene.ticked()) return step(scene.done());
  at('K1');
  if (arm === 'order') {
    await step(scene.reach());
    await step(scene.answer(paysThisTime ? 'Not yet' : 'Paid'));
    if (!paysThisTime) settled();
  }
  if (paysThisTime) {
    await step(scene.reach());
    at('KP');
    await step(scene.pay());
    settled();
    at('K2');
    if (first) say('Drop the agent.', 'It has paid Ada. It hasn’t ticked the box.');
  }
  await step(scene.lift());
  if (first) {
    lever.dataset.now = '';
    await step(scene.hover(again ? 4000 : Infinity));
  }
  await step(scene.tick(() => at('K3')));
  await step(scene.done());
}

async function round(next: Arm) {
  again = turn > 0 && arm === next && !reduced();
  arm = next;
  turn++;
  const id = ++take;
  point = 'KM';
  $('acts').hidden = $('proof').hidden = true;
  root.dataset.phase = 'ready';
  say('Drop the agent.', arm === 'order' ? 'Now it asks Payments about the order first.' : 'It’s an AI agent. It’s about to pay Ada back.');
  const f = data.frameworks[(turn - 1) % data.frameworks.length];
  const runOf = (p: Point) => runs[`${f.id}|${arm}|${p}`];
  if (turn > 1) await scene.reset();

  const pulled = new Promise<true>((ok) => (pull = () => ok(true)));
  armed = true;
  lever.disabled = false;
  $('leverName').textContent = 'Pull the lever: drop the agent';
  const crashed = await Promise.race([pulled, work(id, true, true).then(() => false, (e) => (e instanceof Stopped ? new Promise<never>(() => {}) : Promise.reject(e)))]);
  armed = false;
  lever.disabled = true;
  delete lever.dataset.now;

  const run = runOf(crashed ? point : 'K0');
  $('run').textContent = `This is one, on ${f.label} ${f.version}, slowed down.`;
  $('run').title = run.runTag;
  if (crashed) {
    const id2 = ++take;
    root.dataset.phase = 'crash';
    say('Crash.', '');
    await scene.drop();
    const back = ((run.backMs! - run.killMs!) / 1000).toFixed(1);
    say('It’s back.', `${back} seconds later. All it knows is what’s on the wall.`);
    await scene.enter();
    // The verdict comes with the money. The agent, none the wiser, goes on to tick its box.
    let told = false;
    const settled = () => {
      if (!told && id2 === take) end(point, run);
      told = true;
    };
    await work(id2, scene.paid() < run.refunds, false, settled).then(settled, (e) => {
      if (!(e instanceof Stopped)) throw e;
    });
  } else end('K0', run);
}

const WHY: Record<Point, [string, string]> = {
  K0: ['Nobody dropped it in time.', 'left alone'],
  KM: ['You dropped it before it paid. Wait for the money.', 'killed before the refund'],
  K1: ['You dropped it before it paid. Wait for the money.', 'killed before the refund'],
  KP: ['The money was already on its way.', 'killed while the payment was on its way'],
  K2: ['It paid, crashed, forgot and paid again.', 'killed right after the refund'],
  K3: ['The box was ticked, so it moved on. Try before the tick.', 'killed after the refund was saved'],
};

function end(p: Point, run: Run) {
  const c = counts[`${arm}|${p}`];
  const twice = run.refunds > 1;
  const n = twice ? c.twice : c.once;
  const [why, when] = WHY[p];
  const fixed = arm === 'order' && (p === 'K2' || p === 'KP');
  root.dataset.phase = twice ? 'twice' : 'once';
  say(twice ? 'Paid twice.' : 'Paid once.', fixed ? 'It asked Payments, and Payments remembered.' : why);
  $('num').textContent = `${n} of ${c.runs}`;
  $('what').textContent = `real agent runs, ${when}${arm === 'order' ? ' with the fix' : ''}, paid ${twice ? 'twice' : 'once'}.`;
  $('proof').hidden = $('acts').hidden = false;
  $('fix').classList.toggle('quiet', arm === 'order');
  $('fix').textContent = arm === 'order' ? 'Take the fix away' : 'Make it ask first';
  $('leverName').textContent = 'Again from the start';
  lever.disabled = false;
  if (byKey) $('fix').focus({ preventScroll: true });
}

const drop = () => {
  if (!$('acts').hidden) return go(arm);
  if (!armed) return;
  armed = false;
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(30);
  pull!();
};
scene.onPull(drop);
addEventListener('pointerdown', () => (byKey = false), true);
addEventListener('keydown', (e) => {
  byKey = true;
  if (e.key !== ' ' || e.repeat || lever.disabled || scrollY > innerHeight / 3) return;
  if (document.activeElement && document.activeElement !== document.body) return;
  e.preventDefault();
  drop();
});
const go = (next: Arm) => {
  round(next);
  if (byKey) lever.focus({ preventScroll: true });
};
$('fix').onclick = () => go(arm === 'order' ? 'unguarded' : 'order');
$('again').onclick = () => go(arm);

document.fonts.ready.then(() => sleep(250)).then(() => round('unguarded'));
