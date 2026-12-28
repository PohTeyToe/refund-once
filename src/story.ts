// The five scenes. Each plays once by itself when it comes into view, one at a time, and ends at rest with the
// answer standing there. The visitor may stop it anywhere, pull the lever themselves, or watch it again. How a
// scene ends comes from data/: whether Ada was paid again in the agent runs where the same thing went wrong.
import data from 'virtual:page-data';
import { reduced } from './draw.ts';
import { createRoom, type Start } from './room.ts';

type Room = ReturnType<typeof createRoom>;
type Say = (head: string, line?: string) => void;
const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;

type Story = {
  id: string;
  numbers?: 'request' | 'order';
  order?: string;
  /** Where it begins, and where it waits for the press. */
  start: Start;
  ready?: Start;
  press: 'lever' | 'bubble' | 'plug';
  /** What happens before the press, and how long the words need to be read until then. */
  lead?: (room: Room) => Promise<unknown>;
  rest: number;
  /** What the words say as soon as it is pressed. They change next while nothing moves. */
  answer: string;
  /** The first line may still be needed after the press. */
  keep?: boolean;
  play: (room: Room, say: Say) => Promise<unknown>;
};

/** `fresh`: plays when it comes into view. `ready`: at its beginning, in the visitor's hands. */
type State = 'fresh' | 'ready' | 'running' | 'stopped' | 'done';
type Scene = ReturnType<typeof createScene>;
const scenes: Scene[] = [];
let inView: Scene | null = null;
let quiet = false; // the visitor pressed Pause: nothing starts by itself until they say so

function createScene(story: Story) {
  const root = $(`#${story.id}`), button = $<HTMLButtonElement>(`.${story.press}`, root);
  const [toggle, over, onward] = [$<HTMLButtonElement>('.toggle', root), $<HTMLButtonElement>('.over', root), $<HTMLAnchorElement>('.next', root)];
  const [head, line] = [$('h2', root), $('.line', root)], first = [head.textContent!, line.textContent!] as const;
  const room = createRoom(root, story);
  let state: State = 'fresh', byHand = false, pressed = false, rested = false;

  const answer = () => say(story.answer, story.keep ? first[1] : '');
  const say: Say = (h, l = '') => {
    if (head.textContent !== h) head.textContent = h;
    line.textContent = l;
  };
  function show(next = state) {
    state = next;
    root.dataset.state = state;
    const away = document.hidden || inView !== me;
    room.hold(state === 'stopped' || (state === 'running' && away));
    if (state === 'done' && away && !rested) room.rest();
    rested = state === 'done' && away;
    toggle.textContent = { fresh: 'Play', ready: 'Play', running: 'Pause', stopped: 'Go on', done: 'Play again' }[state];
    toggle.hidden = state === 'fresh' && !quiet;
    over.textContent = state === 'done' ? 'Try it' : 'Start over';
    over.hidden = !(state === 'done' || (state === 'stopped' && pressed));
    onward.classList.toggle('there', state === 'done');
    const usable = !pressed && !byHand;
    if (!usable && document.activeElement === button) toggle.focus({ preventScroll: true });
    if (button.disabled === usable) {
      button.disabled = !usable;
      room.wake(); // the lever shows it
    }
  }
  function end() {
    root.dataset.end = String(room.paid());
    show('done');
  }

  async function run(hand: boolean, lead = true) {
    byHand = hand;
    pressed = false;
    delete root.dataset.end;
    if (hand) answer();
    else say(...first);
    room.hurry(hand);
    show('running');
    if (lead) await story.lead?.(room);
    if (!byHand) await room.pause(story.rest);
    if (!byHand) await room.pressItself();
    pressed = true;
    room.hurry(false);
    answer();
    show();
    await story.play(room, say);
    end();
    // Once, and only how it ended.
    $('#result').textContent = `${head.textContent} ${line.textContent}`;
  }

  const me = {
    root,
    show,
    get state() {
      return state;
    },
    /** By itself, once. */
    start: () => void run(false),
    /** The visitor pressed something while it was playing by itself. */
    stop() {
      if (state === 'running' && !byHand) show('stopped');
    },
    /** For whoever asked for less motion: how it ends, at once. */
    async finish() {
      await room.finish(async () => {
        await story.lead?.(room);
        await story.play(room, say);
      });
      pressed = true;
      end();
    },
  };

  function press() {
    look(me);
    if (state === 'fresh' || state === 'ready') return void run(true, state === 'fresh');
    // It was still getting there by itself. Now it's the visitor's.
    byHand = true;
    answer();
    room.hurry(true);
    show('running');
  }
  if (story.press === 'bubble') button.addEventListener('click', press);
  else room.onPull(button, press);

  toggle.addEventListener('click', async () => {
    look(me);
    if (state === 'running') {
      quiet = true;
      show('stopped');
      return showAll();
    }
    quiet = false;
    showAll();
    if (state === 'stopped') return show('running');
    if (state === 'fresh') return void run(false);
    const again = state === 'done';
    state = 'running'; // no second press while it goes back
    if (again || story.ready) {
      byHand = true;
      say(...first);
      show();
      await room.reset(story.start);
    }
    void run(false);
  });
  over.addEventListener('click', async () => {
    const byKey = over.matches(':focus-visible');
    delete root.dataset.end;
    say(...first);
    state = 'running'; // no second press while it goes back
    byHand = true;
    show();
    await room.reset(story.ready ?? story.start);
    pressed = byHand = false;
    show('ready');
    void room.nudge();
    if (byKey) button.focus({ preventScroll: true });
  });
  onward.addEventListener('click', (e) => {
    const to = root.nextElementSibling as HTMLElement;
    e.preventDefault();
    to.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth' });
    to.tabIndex = -1;
    to.focus({ preventScroll: true });
  });
  return me;
}

const showAll = () => scenes.forEach((s) => s.show());

// ---- which scene has its turn
let timer = 0;
/** Finds the scene in view. Only that one runs; one that is scrolled away waits until it is back. */
function look(pick?: Scene) {
  const seen = (s: Scene) => {
    const { top, bottom, height } = s.root.getBoundingClientRect();
    return (Math.min(bottom, innerHeight) - Math.max(top, 0)) / Math.min(height, innerHeight);
  };
  const best = pick ?? scenes.reduce((a, b) => (seen(b) > seen(a) ? b : a));
  const next = pick || seen(best) > 0.65 ? best : inView && seen(inView) > 0.35 ? inView : null;
  if (next !== inView) {
    inView = next;
    showAll();
  }
  clearTimeout(timer);
  // Somebody who scrolls past doesn't start it.
  if (inView?.state === 'fresh' && !quiet && !document.hidden) timer = window.setTimeout(() => inView?.state === 'fresh' && !quiet && inView.start(), 450);
}

// ---- the visitor takes over
const stop = () => inView?.stop();
const isControl = (e: Event) => !!(e.target as Element).closest?.('.toggle, .over');
let touch: { id: number; x: number; y: number } | null = null;

function listen() {
  let waiting = false;
  const onScroll = () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      look();
    });
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  document.addEventListener('visibilitychange', () => {
    showAll();
    look();
  });
  // A finger may only want to scroll, so elsewhere than on a knob it counts when it lifts.
  addEventListener('pointerdown', (e) => {
    if (e.button || isControl(e)) return;
    if (e.pointerType === 'touch' && !(e.target as Element).closest('.lever, .plug, .bubble')) touch = { id: e.pointerId, x: e.clientX, y: e.clientY };
    else stop();
  }, true);
  addEventListener('pointerup', (e) => {
    if (touch?.id === e.pointerId && Math.hypot(e.clientX - touch.x, e.clientY - touch.y) < 10) stop();
    touch = null;
  }, true);
  addEventListener('pointercancel', () => (touch = null), true);
  const SCROLLS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'], ALONE = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'];
  addEventListener('keydown', (e) => {
    if (isControl(e) || e.ctrlKey || e.metaKey || e.altKey || SCROLLS.includes(e.key) || ALONE.includes(e.key)) return;
    // Space stops a film; here it shouldn't scroll away from it as well.
    if (e.key === ' ' && inView?.state === 'running' && e.target === document.body) e.preventDefault();
    stop();
  }, true);
}

// ---- the five stories
/** How often Ada was paid in most of these runs. tests/page.test.ts makes sure it was in all of them. */
const refunds = (runs: number[]) => (runs.filter((r) => r > 1).length > runs.length / 2 ? 2 : 1);

/** It crashes, comes back and asks Payments again. */
const crash = (paid: number, back: string, verdict: [string, string]) => async (room: Room, say: Say) => {
  await room.drop();
  await room.pause(300);
  await room.enter();
  say('It’s back.', back);
  await room.read(1900);
  await settle(room, paid, () => say(...verdict));
};
const again = (paid: number, verdict: [string, string]) => async (room: Room, say: Say) => {
  await room.adaAsks();
  await room.read();
  await settle(room, paid, () => say(...verdict));
};
async function settle(room: Room, paid: number, verdict: () => void) {
  await room.ask();
  await (paid > 1 ? room.pay() : room.refuse());
  verdict();
  await room.tick();
}

const { runs } = data;
const STORIES: Story[] = [
  {
    id: 'crash', start: 'before', ready: 'paid', press: 'lever', rest: 350, answer: 'Crash.',
    async lead(room) {
      await room.pause(1500); // the first words want to be read before anything moves
      await room.ask();
      await room.pay();
      await room.lift();
    },
    play: crash(refunds(runs['unguarded|K2']), 'The box is empty, so it pays again.', ['Ada got paid twice.', 'Nothing told it that she already had her money.']),
  },
  { id: 'request', numbers: 'request', start: 'paid', press: 'lever', rest: 2300, answer: 'Crash.', play: crash(refunds(runs['key|K2']), 'But it still has No. 1.', ['Paid once.', 'Payments had already paid No. 1.']) },
  { id: 'again', numbers: 'request', start: 'done', press: 'bubble', rest: 1200, answer: 'Ada asks again.', play: again(refunds(runs['key|DUP']), ['Paid twice.', 'Her new message got a new number.']) },
  { id: 'order', numbers: 'order', start: 'done', press: 'bubble', rest: 2600, answer: 'Ada asks again.', keep: true, play: again(refunds(runs['order|DUP']), ['Paid once.', 'Same order, same number.']) },
  {
    // Another order of hers. In the bench every sixth order from A-2000 is Ada's for $32.
    id: 'down', numbers: 'order', order: 'A-2006', start: 'before', press: 'plug', rest: 2300, answer: 'Payments is down.',
    async play(room, say) {
      await room.payDown();
      await room.read();
      await room.reach();
      await room.knock();
      await room.lower();
      await room.leaveOrder();
      say('Not paid.', 'The order waits for a person.');
    },
  },
];

export async function tell() {
  for (const s of STORIES) scenes.push(createScene(s));
  showAll();
  await document.fonts.ready;
  if (reduced()) for (const s of scenes) await s.finish();
  listen();
  look();
}
