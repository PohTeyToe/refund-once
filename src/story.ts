// What a pull means, step by step. How it ends comes from data/: whether Ada was paid again in the agent
// runs where the same thing went wrong.
import data from 'virtual:page-data';
import { createRoom, Stopped } from './room.ts';

const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;

/** How most of them ended, and how many that is. */
function ending(all: number[]) {
  const often = (n: number) => all.filter((r) => r === n).length;
  const refunds = [0, 1, 2].sort((a, b) => often(b) - often(a))[0];
  return { refunds, count: `${often(refunds)}\u00a0of\u00a0${all.length}` };
}

/** A floor's own words, and a way to start one of its stories that stops the one before. */
function floor(root: HTMLElement, room: ReturnType<typeof createRoom>) {
  const told = new Set<string>();
  const [head, line] = [$('h1,h2', root), $('.line', root)];
  return {
    say(h: string, l = '') {
      if (head.textContent !== h) head.textContent = h;
      line.textContent = l;
    },
    tell(name: string, story: () => Promise<unknown>) {
      delete root.dataset.end;
      room.seenBefore(told.has(name));
      story().catch((e) => {
        if (!(e instanceof Stopped)) throw e;
      });
    },
    end(name: string, refunds: number) {
      told.add(name);
      root.dataset.end = `${name} ${refunds}`;
    },
  };
}

/** 1. It crashes after paying, and pays again. */
export function crashFloor(root: HTMLElement) {
  const room = createRoom(root, { start: 'paid' });
  const { say, tell, end } = floor(root, room);
  const { refunds, count } = ending(data.runs['unguarded|K2']);
  room.onPull($<HTMLButtonElement>('.lever', root), () =>
    tell('twice', async () => {
      await room.ready('paid');
      say('Crash.');
      await room.drop(() => say('It comes back.', 'All it knows is what’s on the wall.'));
      await room.enter();
      await room.read();
      await room.ask();
      if (refunds > 1) await room.pay();
      say('Ada got paid twice.', `It happened in ${count} real crashes with nothing to stop it.`);
      end('twice', refunds);
      await room.back();
    }),
  );
}

/** 2. The usual fix gives each request a number. It stops the crash, then Ada asks again. */
export function requestFloor(root: HTMLElement) {
  const room = createRoom(root, { numbers: 'request', start: 'paid' });
  const { say, tell, end } = floor(root, room);
  const bubble = $('.bubble', root);
  let shown = false;
  room.showBubble(false);
  room.onPull($<HTMLButtonElement>('.lever', root), () =>
    tell('crash', async () => {
      const { refunds, count } = ending(data.runs['key|K2']);
      if (shown) room.showBubble(true);
      await room.ready('paid');
      say('Crash.');
      await room.drop(() => say('It comes back.', 'The number is still on the wall.'));
      await room.enter();
      await room.read();
      await room.takeNumber();
      await room.ask();
      if (refunds > 1) await room.pay();
      else await room.refuse();
      say('Paid once.', `Payments had already paid No. 1, in ${count} agent runs.`);
      end('crash', refunds);
      await room.back();
      if (!shown) await room.next();
      shown = true;
    }),
  );
  bubble.addEventListener('click', () =>
    tell('again', async () => {
      const { refunds, count } = ending(data.runs['key|DUP']);
      room.showBubble(true);
      await room.ready('done');
      say('Ada asks again.');
      await room.adaAsks();
      await room.read();
      await room.takeNumber();
      await room.ask();
      if (refunds > 1) await room.pay();
      else await room.refuse();
      say('Paid twice.', `Her new message got a new number, in ${count} agent runs.`);
      end('again', refunds);
      await room.back();
      await room.next();
    }),
  );
}

/** 3. The order's own number stays the same, however often somebody asks. */
export function orderFloor(root: HTMLElement) {
  const room = createRoom(root, { numbers: 'order', start: 'done' });
  const { say, tell, end } = floor(root, room);
  const { refunds, count } = ending(data.runs['order|DUP']);
  $('.bubble', root).addEventListener('click', () =>
    tell('again', async () => {
      room.showBubble(true);
      await room.ready('done');
      say('Ada asks again.');
      await room.adaAsks();
      await room.read();
      await room.takeNumber();
      await room.ask();
      if (refunds > 1) await room.pay();
      else await room.refuse();
      say('Paid once.', `Same order, same number, in ${count} agent runs.`);
      end('again', refunds);
      await room.back();
      await room.next();
    }),
  );
}

/** 4. When Payments doesn't answer, the agent doesn't guess. Tried on the refund code alone. */
export function downFloor(root: HTMLElement) {
  const room = createRoom(root, { numbers: 'order', start: 'before' });
  const { say, tell, end } = floor(root, room);
  const c = data.down;
  room.onPull($<HTMLButtonElement>('.plug', root), () =>
    tell('down', async () => {
      await room.ready('before');
      say('Payments is down.');
      await room.payDown();
      await room.read();
      await room.takeNumber();
      await room.ask();
      await room.knock();
      say('Not paid.', `The order waits for a person, in ${c.forAPerson}\u00a0of\u00a0${c.orders} tries of the refund code alone.`);
      end('down', c.twice ? 2 : c.once ? 1 : 0);
      await room.leaveOrder();
    }),
  );
}
