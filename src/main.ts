import data from 'virtual:page-data';
import { heaps } from './heaps.ts';
import { inHundred, SHOWN, total } from './page-data.ts';
import { CRASHES } from './guards.ts';
import { tell } from './story.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

tell();
heaps($('#all'));

// For programmers: closed at first, opened by its own link (#programmers).
/** "the Vercel AI SDK", but "LangGraph". */
const name = (framework: string) => (framework.includes('SDK') ? `the ${framework}` : framework);
const list = (words: string[]) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(words);
const count = (n: number) => n.toLocaleString('en');
const [none, key, order] = SHOWN.map((a) => total(data.heaps, a.id));
const twice = (runs: number[]) => runs.filter((n) => n > 1).length;
const of = (runs: number[]) => `${twice(runs)} of ${runs.length}`;
const [oldKey, oldOrder] = [data.runs['key|OLD'], data.runs['order|OLD']];
const lack = data.heaps.filter((h) => !h.arms.key).map((h) => name(h.framework));
$('#counts').textContent =
  `Paid twice: ${count(none.twice)} of ${count(none.runs)} agent runs with no key, ${count(key.twice)} of ${count(key.runs)} with a key per request, ${count(order.twice)} of ${count(order.runs)} with a key from the order.` +
  (lack.length ? ` The key per request can’t be built in ${list(lack)}.` : '');
$('#scenes').textContent =
  `Each scene shows one kind of failure, which ended the same way every time. The last picture adds up all ${Object.keys(CRASHES).length} kinds, also crashes at harmless moments, which never pay twice. That is why it shows ${inHundred(none)} and not 100. ` +
  `Paid twice after a crash right after the payment: ${of(data.runs['unguarded|K2'])} with no key, ${of(data.runs['key|K2'])} with a key per request. ` +
  `After a second message: ${of(data.runs['key|DUP'])} with a key per request, ${of(data.runs['order|DUP'])} with the order’s. ` +
  `The plug was tried on the refund code by itself: ${data.down.forAPerson} of ${data.down.orders} orders were left for a person.`;
$('#old').textContent = `After a restart from an older save: ${of(oldKey)} with a key per request, ${of(oldOrder)} with the order’s.`;
$('#instant').textContent = `When the model and the payment service answer at once, the key per request also paid twice after a plain crash: ${list(data.instant.map((v) => `in ${v.twice} of ${v.runs} runs on ${name(v.framework)}`))}.`;
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
$('#many').textContent = COUNT[data.heaps.length] ?? String(data.heaps.length);
$('#makers').textContent = list(data.heaps.map((h) => name(h.framework)));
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
