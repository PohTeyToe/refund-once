// What a pull means. Where the agent is, or which cord it was, decides which failure from data/ this is;
// the logged run for that failure decides whether Ada is paid again.
import data from 'virtual:page-data';
import type { Run } from './page-data.ts';
import { createRoom, type Room, Stopped } from './room.ts';

const $ = (sel: string, root: ParentNode = document) => root.querySelector<HTMLElement>(sel)!;
const played: Record<string, number> = {};
/** The next logged run that ended the way most did, its number, and how many most were. */
function nextRun(key: string) {
  const all = data.runs[key];
  const often = (refunds: number) => all.filter((r) => r.refunds === refunds);
  const usual = often(1).length > often(2).length ? often(1) : often(2);
  const run = usual[(played[key] ??= 0) % usual.length];
  played[key]++;
  return { run, number: all.indexOf(run) + 1, of: all.length, same: usual.length };
}

const share = (n: number, of: number) => `${n}\u00a0of\u00a0${of}`;

function teller(root: HTMLElement) {
  const [head, line] = [$('h1,h2', root), $('.line', root)];
  return (h: string, l: string) => {
    if (head.textContent !== h) head.textContent = h;
    line.textContent = l;
  };
}
const quiet = (p: Promise<unknown>) =>
  p.catch((e) => {
    if (!(e instanceof Stopped)) throw e;
  });

// ---- 1. The trapdoor

type Point = 'K1' | 'KP' | 'K2'; // the refund starts, the money is on its way, the money is there

export function openingRoom(root: HTMLElement) {
  const room = createRoom(root, { keys: 'none', start: 'before' });
  const say = teller(root);
  let point: Point = 'K1';

  /** The first refund, up to the moment before the box is ticked. There the agent waits for the visitor. */
  async function begin() {
    await document.fonts.ready;
    await room.reach();
    point = 'KP';
    const paying = room.pay();
    await paying;
    point = 'K2';
    say('Drop the agent.', 'It has refunded Ada, but hasn’t ticked the box yet.');
    await room.back();
    await room.lift();
    room.beckon();
  }

  async function drop() {
    const at = point;
    const { run, number, of, same } = nextRun(`unguarded|${at}`);
    if (at === 'K2') await room.ready();
    point = 'K2'; // every later pull lands in the gap between the money and the tick
    say('Crash.', '');
    await room.drop();
    say('It comes back.', `${(run.goneMs! / 1000).toFixed(1)} seconds later, knowing only what’s on the wall.`);
    await room.enter();
    await room.read();
    if (run.refunds > room.paid()) {
      await room.reach();
      await room.pay();
    }
    const twice = run.refunds > 1;
    if (twice) say('Ada got paid twice.', `The same happened in ${share(same, of)} real crashes. This was number ${number}, on ${run.framework}.`);
    else say('Paid once.', `You were too quick: the money hadn’t moved. Try again now.`);
    root.dataset.end = twice ? 'twice' : 'once';
    await room.back();
    await room.lift();
    await room.tick();
    await room.nod();
  }

  room.addPull($('.lever', root) as HTMLButtonElement, 'door', () => {
    delete root.dataset.end;
    quiet(drop());
  });
  quiet(begin());
  return room;
}

// ---- 2 and 3. The same failures against a key

type Cause = 'crash' | 'rewind' | 'again' | 'later' | 'down';
const POINT = { crash: 'K2', rewind: 'OLD', again: 'DUP' } as const;
const PEEK = { crash: 'door', rewind: 'note', again: 'wave', later: 'night', down: 'sleep' } as const;

const CAPTION: Record<Cause, string> = { crash: 'Crash.', rewind: 'Crash, with old notes.', again: 'Ada asks again.', later: 'Crash, then 25 hours.', down: 'Payments is down.' };
const LINES: Record<'key' | 'order', Partial<Record<Cause, string>>> = {
  key: {
    crash: 'It used the same key, so Payments kept its money.',
    rewind: 'Its notes went back to before the key, so it cut another.',
    again: 'A second message is a new tool call, with a new key.',
    later: 'Payments throws keys away after 24 hours.',
  },
  order: {
    crash: 'It asked first, and Payments had already paid.',
    rewind: 'No notes, but Ada’s order still cuts the same key.',
    again: 'Both messages are about one order, so the key is the same.',
    later: 'The key is gone, but Payments still finds the refund.',
    down: 'Payments never answered, so a person takes over.',
  },
};

/** How a failure ended, and how many of the real ones ended that way. */
function outcome(arm: 'key' | 'order', cause: Cause) {
  if (cause === 'later' || cause === 'down') {
    const c = data.cases[cause === 'later' ? 'expired-key' : 'service-stays-down'][arm];
    const refunds = c.twice ? 2 : c.once ? 1 : 0;
    return { refunds, same: [c.never, c.once, c.twice][refunds], of: c.orders, run: null as Run | null };
  }
  const { run, of, same } = nextRun(`${arm}|${POINT[cause]}`);
  return { refunds: run.refunds, same, of, run };
}

export function keyRoom(root: HTMLElement, arm: 'key' | 'order') {
  const room: Room = createRoom(root, { keys: arm === 'order' ? 'order' : 'call', start: 'paid', pace: 0.85 });
  const say = teller(root);

  async function play(cause: Cause) {
    const end = outcome(arm, cause);
    const verdict = (h: string) => {
      say(h, `${LINES[arm][cause]} ${share(end.same, end.of)} real runs.`);
      root.dataset.end = `${cause} ${end.refunds}`;
    };
    say(CAPTION[cause], '');
    await room.ready(cause !== 'down');
    if (cause === 'down') {
      await room.payDown();
      await room.takeKey();
      await room.reach();
      await room.knock(3);
      verdict('Not paid.');
      return room.handOver();
    }
    if (cause === 'again') {
      await room.lift();
      await room.tick();
      await room.adaAsks();
    } else {
      await room.drop();
      if (cause === 'rewind') await room.rewind();
      if (cause === 'later') await room.dayPasses();
      await room.enter();
    }
    await room.read();
    const hadKey = cause === 'crash' || arm === 'order';
    await room.takeKey();
    await room.reach();
    if (end.refunds > room.paid()) {
      await room.pay();
      verdict('Paid twice.');
    } else {
      await room.refuse(hadKey && cause !== 'later');
      verdict('Paid once.');
    }
    await room.back();
    await room.lift();
    await room.tick();
    await room.nod();
  }

  for (const b of root.querySelectorAll<HTMLButtonElement>('.cord')) {
    const cause = b.dataset.cause as Cause;
    room.addPull(b, PEEK[cause], () => {
      delete root.dataset.end;
      quiet(play(cause));
    });
  }
  return room;
}
