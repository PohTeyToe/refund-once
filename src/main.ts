import data from 'virtual:page-data';
import { heapRoom, heapTable } from './heaps.ts';
import { keyRoom, openingRoom } from './story.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

for (const { framework } of data.heaps) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = framework;
  $('.names').append(b);
}
heapTable($('#all table'));

openingRoom($('#drop'));
keyRoom($('#usual'), 'key');
keyRoom($('#holds'), 'order');
heapRoom($('#all'));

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
