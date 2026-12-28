import data from 'virtual:page-data';
import { heapRoom } from './heaps.ts';
import { keyRoom, openingRoom } from './story.ts';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

openingRoom($('#drop'));
keyRoom($('#usual'), 'key');
keyRoom($('#holds'), 'order');
heapRoom($('#all'));
$('#many').textContent = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][data.heaps.length] ?? String(data.heaps.length);
$('#makers').textContent = new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(data.heaps.map((h) => h.framework));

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
