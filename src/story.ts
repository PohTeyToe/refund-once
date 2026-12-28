// What a pull means. Where the agent is, or which cord it was, decides which failure from data/ this is;
// what was measured for that failure decides whether Ada is paid again.
import data from 'virtual:page-data';
import { createRoom, Stopped } from './room.ts';

const $ = (sel: string, root: ParentNode = document) => root.querySelector<HTMLElement>(sel)!;

type Ending = { refunds: number; same: number; of: number };
const played: Record<string, number> = {};
/** The next agent run that ended the way most did, and how many that is. */
function nextRun(key: string): Ending {
  const all = data.runs[key];
  const often = (refunds: number) => all.filter((r) => r === refunds);
  const usual = often(1).length > often(2).length ? often(1) : often(2);
  const refunds = usual[(played[key] ??= 0) % usual.length];
  played[key]++;
  return { refunds, same: usual.length, of: all.length };
}
const share = (e: Ending) => `${e.same}\u00a0of\u00a0${e.of}`;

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
    await room.pay();
    point = 'K2';
    say('Drop the AI agent.', 'It has refunded Ada, but hasn’t ticked the box yet.');
    await room.back();
    await room.lift();
    room.beckon();
  }

  async function drop() {
    const end = nextRun(`unguarded|${point}`);
    if (point === 'K2') await room.ready();
    point = 'K2'; // every later pull lands in the gap between the money and the tick
    say('Crash.', '');
    await room.drop(() => say('It comes back.', 'All it knows is what’s on the wall.'));
    await room.enter();
    await room.read();
    if (end.refunds > room.paid()) {
      await room.reach();
      await room.pay();
    }
    const twice = end.refunds > 1;
    if (twice) say('Ada got paid twice.', `${share(end)} real crashes with no key ended like this.`);
    else say('Paid once.', 'You were too quick: the money hadn’t moved. Try again now.');
    root.dataset.end = twice ? 'twice' : 'once';
    room.setPace(0.7);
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
}

// ---- 2 and 3. The same failures against a key

type Cause = 'crash' | 'save' | 'again' | 'later' | 'down';
const POINT = { crash: 'K2', save: 'OLD', again: 'DUP' } as const;
const PEEK = { crash: 'door', save: 'note', again: 'wave', later: 'night', down: 'sleep' } as const;

const CAPTION: Record<Cause, string> = { crash: 'Crash.', save: 'It restarts from an older save.', again: 'Ada asks again.', later: 'Back after 25 hours.', down: 'Payments is down.' };
const LINES: Record<'key' | 'order', Partial<Record<Cause, string>>> = {
  key: {
    crash: 'It used the same key, so Payments kept its money.',
    save: 'That save had no key in it yet, so it cut a new one.',
    again: 'A second message is a new tool call, with a new key.',
    later: 'Payments throws keys away after 24 hours.',
  },
  order: {
    crash: 'It asked first, and Payments had already paid.',
    save: 'The save is older, but the order still makes the same key.',
    again: 'Both messages are about one order, so the key is the same.',
    later: 'The key is gone, but Payments still finds the refund.',
    down: 'Payments never answered, so the order is left for a person.',
  },
};

/** How a failure ended. Two of them were tried on the refund code alone, and the day in between is a moved clock. */
function outcome(arm: 'key' | 'order', cause: Cause) {
  if (cause !== 'later' && cause !== 'down') {
    const end = nextRun(`${arm}|${POINT[cause]}`);
    return { ...end, count: `${share(end)} agent runs.` };
  }
  const c = data.cases[cause === 'later' ? 'expired-key' : 'service-stays-down'][arm];
  const refunds = c.twice ? 2 : c.once ? 1 : 0;
  const end = { refunds, same: [c.never, c.once, c.twice][refunds], of: c.orders };
  return { ...end, count: `${share(end)} tries of the refund code alone${cause === 'later' ? ', clock moved ahead' : ''}.` };
}

export function keyRoom(root: HTMLElement, arm: 'key' | 'order') {
  const room = createRoom(root, { keys: arm === 'order' ? 'order' : 'call', start: 'paid' });
  const say = teller(root);
  let pulled = 0;

  async function play(cause: Cause) {
    const end = outcome(arm, cause);
    const verdict = (h: string) => {
      say(h, `${LINES[arm][cause]} ${end.count}`);
      root.dataset.end = `${cause} ${end.refunds}`;
    };
    // Whoever pulls a second cord knows the way: it comes back in half the time.
    room.setPace(pulled++ ? 0.45 : 0.8);
    say(CAPTION[cause], '');
    const finished = cause === 'again' && room.finished();
    if (!finished) await room.ready(cause !== 'down');
    if (cause === 'down') {
      room.setPace(0.8); // this one is new to everybody
      await room.payDown();
      await room.takeKey();
      await room.reach();
      await room.knock();
      verdict('Not paid.');
      return room.leaveOrder();
    }
    if (cause === 'again') {
      await room.adaAsks();
      if (!finished) {
        await room.lift();
        await room.tick();
      }
      await room.newJob();
    } else {
      await room.drop(() => {
        if (cause === 'crash') say('It comes back.', '');
      });
      if (cause === 'save') await room.rewind();
      if (cause === 'later') await room.dayPasses();
      await room.enter();
    }
    await room.read();
    await room.takeKey();
    await room.reach();
    if (end.refunds > room.paid()) {
      await room.pay();
      verdict('Paid twice.');
    } else {
      await room.refuse(cause !== 'later');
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
}
