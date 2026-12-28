import data from 'virtual:page-data';
import { heaps } from './heaps.ts';
import { SHOWN, total } from './page-data.ts';
import { crashFloor, downFloor, orderFloor, requestFloor } from './story.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

crashFloor($('#crash'));
requestFloor($('#request'));
orderFloor($('#order'));
downFloor($('#down'));
heaps($('#all'));

// For programmers: closed at first, opened by its own link (#programmers).
const list = (words: string[]) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(words);
const count = (n: number) => n.toLocaleString('en');
const [none, key, order] = SHOWN.map((a) => total(data.heaps, a.id));
const twice = (runs: number[]) => runs.filter((n) => n > 1).length;
const [oldKey, oldOrder] = [data.runs['key|OLD'], data.runs['order|OLD']];
const lack = data.heaps.filter((h) => !h.arms.key).map((h) => h.framework);
$('#counts').textContent =
  `Paid twice: ${count(none.twice)} of ${count(none.runs)} agent runs with no key, ${count(key.twice)} of ${count(key.runs)} with a key per request, ${count(order.twice)} of ${count(order.runs)} with a key from the order.` +
  (lack.length ? ` The key per request can’t be built in ${list(lack)}.` : '');
$('#old').textContent = `After a restart from an older save, the key per request paid twice in ${twice(oldKey)} of ${oldKey.length} runs, the order’s key in ${twice(oldOrder)} of ${oldOrder.length}.`;
$('#instant').textContent = `When the model and the payment service answer at once, the key per request also paid twice after a plain crash: ${list(data.instant.map((v) => `in ${v.twice} of ${v.runs} runs on ${v.framework}`))}.`;
$('#makers').textContent = list(data.heaps.map((h) => h.framework));
const fold = $<HTMLDetailsElement>('#programmers');
const unfold = () => {
  if (location.hash !== '#programmers') return;
  fold.open = true;
  fold.scrollIntoView();
};
addEventListener('hashchange', unfold);
unfold();

// What the Tab key reaches brings its whole floor into view, not just itself.
for (const floor of document.querySelectorAll<HTMLElement>('.room'))
  floor.addEventListener('focusin', (e) => {
    if (!(e.target as HTMLElement).matches(':focus-visible')) return;
    requestAnimationFrame(() => {
      const [{ top }, ground] = [floor.getBoundingClientRect(), floor.querySelector('.ground')!.getBoundingClientRect()];
      if (top < 0 || ground.top > innerHeight - 160) floor.scrollIntoView({ block: 'start' });
    });
  });

const copy = $('#copy');
copy.addEventListener('click', async () => {
  const code = $('#programmers code');
  try {
    await navigator.clipboard.writeText(code.textContent!);
    copy.textContent = 'Copied';
  } catch {
    // No clipboard here: leave the code selected, ready to copy by hand.
    getSelection()!.selectAllChildren(code);
    copy.textContent = 'Selected';
  }
  setTimeout(() => (copy.textContent = 'Copy'), 1800);
});
