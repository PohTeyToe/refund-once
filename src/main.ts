import data from 'virtual:page-data';
import { heaps } from './heaps.ts';
import { crashFloor, downFloor, orderFloor, requestFloor } from './story.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

crashFloor($('#crash'));
requestFloor($('#request'));
orderFloor($('#order'));
downFloor($('#down'));
heaps($('#all'));
$('#makers').textContent = new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(data.heaps.map((h) => h.framework));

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
  const code = $('#fix code');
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
