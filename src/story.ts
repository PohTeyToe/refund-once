// The five scenes, step by step. Each has one thing to press, plays once from there, and stays as it ended. How
// it ends comes from data/: whether Ada was paid again in the agent runs where the same thing went wrong.
// The words answer the press at once. After that they only change while nothing moves.
import data from 'virtual:page-data';
import { createRoom, type Start } from './room.ts';

type Room = ReturnType<typeof createRoom>;
type Say = (head: string, line?: string) => void;
const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel)!;

/** How often Ada was paid in most of these runs. tests/page.test.ts makes sure it was in all of them. */
const refunds = (runs: number[]) => (runs.filter((r) => r > 1).length > runs.length / 2 ? 2 : 1);

function scene(id: string, opts: { numbers?: 'request' | 'order'; start: Start }, press: 'lever' | 'bubble' | 'plug', play: (room: Room, say: Say) => Promise<unknown>) {
  const root = $(`#${id}`), button = $<HTMLButtonElement>(`.${press}`, root), replay = $<HTMLButtonElement>('.replay', root);
  const words = $('.say', root);
  words.tabIndex = -1;
  const [head, line] = [$('h1,h2', root), $('.line', root)], first = [head.textContent!, line.textContent!] as const;
  const room = createRoom(root, opts);
  const say: Say = (h, l = '') => {
    head.textContent = h;
    line.textContent = l;
  };
  const go = async () => {
    const byKey = button.matches(':focus-visible');
    button.disabled = true;
    if (byKey) words.focus({ preventScroll: true });
    await play(room, say);
    replay.hidden = false;
    if (document.activeElement === words) replay.focus({ preventScroll: true });
    root.dataset.end = String(room.paid());
  };
  if (press === 'bubble') button.addEventListener('click', go);
  else room.onPull(button, go);
  replay.addEventListener('click', async () => {
    const byKey = replay.matches(':focus-visible');
    if (byKey) words.focus({ preventScroll: true });
    replay.hidden = true;
    delete root.dataset.end;
    say(...first);
    await room.reset();
    button.disabled = false;
    room.wake();
    if (byKey) button.focus({ preventScroll: true });
  });
}

/** 1 and 2. It pays, crashes, and comes back. */
const crash = (paid: number, back: string, verdict: [string, string]) => async (room: Room, say: Say) => {
  say('Crash.');
  await room.drop();
  await room.pause(300);
  await room.enter();
  say('It’s back.', back);
  await room.pause(1100);
  await room.read();
  await room.ask();
  await (paid > 1 ? room.pay() : room.refuse());
  say(...verdict);
};

/** 3 and 4. Ada asks again. */
const again = (paid: number, verdict: [string, string]) => async (room: Room, say: Say) => {
  say('Ada asks again.');
  await room.adaAsks();
  await room.read();
  await room.ask();
  await (paid > 1 ? room.pay() : room.refuse());
  say(...verdict);
};

export function tell() {
  const { runs } = data;
  scene('crash', { start: 'paid' }, 'lever', crash(refunds(runs['unguarded|K2']), 'All it knows is what’s on the wall.', ['Ada got paid twice.', 'Nothing told it that she already had her money.']));
  scene('request', { numbers: 'request', start: 'paid' }, 'lever', crash(refunds(runs['key|K2']), 'The number is still on the wall.', ['Paid once.', 'Payments had already paid No. 1.']));
  scene('again', { numbers: 'request', start: 'done' }, 'bubble', again(refunds(runs['key|DUP']), ['Paid twice.', 'Her new message got a new number.']));
  scene('order', { numbers: 'order', start: 'done' }, 'bubble', again(refunds(runs['order|DUP']), ['Paid once.', 'Same order, same number.']));
  scene('down', { numbers: 'order', start: 'before' }, 'plug', async (room, say) => {
    say('Payments is down.');
    await room.payDown();
    await room.read();
    await room.reach();
    await room.knock();
    await room.lower();
    await room.leaveOrder();
    say('Not paid.', 'The order waits for a person.');
  });
}
