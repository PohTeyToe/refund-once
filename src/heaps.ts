// The answer, once, at the end: for each guard every coin Ada should never have had, and Ada on top of them.
// Counted from data/, so another framework there only makes the heaps higher.
import data from 'virtual:page-data';
import { C, clamp, el, set, word } from './draw.ts';
import { SHOWN } from './page-data.ts';

const total = (arm: string, k: 'runs' | 'twice') => data.heaps.reduce((n, h) => n + (h.arms[arm]?.[k] ?? 0), 0);

export function heaps(root: HTMLElement) {
  const svg = root.querySelector('svg')!;
  const labels = [...root.querySelectorAll<HTMLElement>('.guards li')];
  SHOWN.forEach((a, i) => (labels[i].querySelector('span')!.textContent = `of ${total(a.id, 'runs').toLocaleString('en')} runs`));

  function draw() {
    const r = root.getBoundingClientRect(), floor = root.querySelector('.ground')!.getBoundingClientRect().top - r.top;
    if (!r.width) return;
    svg.replaceChildren();
    set(svg, { viewBox: `0 0 ${r.width} ${floor + 10}` });
    svg.style.height = `${floor + 10}px`;
    const slots = labels.map((l) => l.getBoundingClientRect());
    const w = Math.min(slots[0].width * 0.84, 300), u = clamp(floor * 0.27, 70, Math.min(170, w * 1.25));
    // The coins are as big as the highest heap allows.
    const most = Math.max(...SHOWN.map((a) => total(a.id, 'twice')), 1), room = floor - u * 1.25 - 24;
    let d = 34;
    while (d > 4 && Math.ceil(most / Math.floor(w / d)) * d * 0.8 > room) d -= 0.5;
    const across = Math.max(1, Math.floor(w / d));

    SHOWN.forEach((arm, a) => {
      const x = slots[a].left - r.left + slots[a].width / 2, n = total(arm.id, 'twice');
      const pile = el(svg, 'g', { fill: C.yellow, stroke: C.ink, 'stroke-width': Math.max(0.8, d * 0.07) });
      for (let i = 0; i < n; i++) {
        const row = Math.floor(i / across), jitter = Math.sin(i * 12.9898 + a * 78.2) * 0.22;
        el(pile, 'circle', { cx: x + ((i % across) - (across - 1) / 2 + (row % 2 ? 0.25 : -0.25) + jitter) * d * 0.98, cy: floor - d * 0.5 - row * d * 0.8, r: d * 0.5 });
      }
      const top = n ? Math.ceil(n / across) * d * 0.8 + d * 0.1 : 0;
      const ada = el(svg, 'g', { transform: `translate(${x} ${floor - top}) scale(${u})` });
      for (const side of [-1, 1]) el(ada, 'path', { fill: 'none', stroke: C.red, 'stroke-width': 0.085, 'stroke-linecap': 'round', d: `M${side * 0.15} -.5Q${side * 0.42} -.52 ${side * 0.36} -.22` });
      el(ada, 'circle', { cx: -0.02, cy: -0.98, r: 0.085, fill: C.ink });
      el(ada, 'path', { fill: C.red, d: 'M-.3 0C-.3-.35-.21-.4-.21-.714A.21 .216 0 0 1 .21-.714C.21-.4 .3-.35 .3 0Z' });
      el(ada, 'path', { fill: C.ink, d: 'M-.216-.69A.216 .24 0 0 1 .216-.69Q.15-.84-.03-.804-.15-.78-.216-.69Z' });
      for (const side of [-1, 1]) {
        el(ada, 'ellipse', { cx: side * 0.081, cy: -0.67, rx: 0.048, ry: 0.055, fill: C.cream });
        el(ada, 'circle', { cx: side * 0.081, cy: n ? -0.645 : -0.67, r: 0.025, fill: C.ink });
      }
      el(ada, 'path', { 'stroke-width': 0.018, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d: n ? 'M-.07-.57Q0-.4 .07-.57Z' : 'M-.04-.57Q0-.535 .04-.57', fill: n ? C.ink : 'none', stroke: n ? C.ink : C.cream });
      set(word(ada, String(n), C.cream), { y: -0.17, 'font-size': n > 999 ? 0.16 : 0.2 });
    });
    el(svg, 'path', { d: `M0 ${floor + 5}H${r.width}`, stroke: C.ink, 'stroke-width': 10 });
  }
  new ResizeObserver(draw).observe(root);
  document.fonts.ready.then(draw);

  // The same picture for people who can't see it: a real table.
  const table = root.querySelector('table')!;
  const row = (cells: string[], head = false) => {
    const tr = table.insertRow();
    cells.forEach((text, i) => {
      const c = document.createElement(head || !i ? 'th' : 'td');
      if (c.tagName === 'TH') c.scope = head ? 'col' : 'row';
      c.textContent = text;
      tr.append(c);
    });
  };
  row(['Framework', ...SHOWN.map((a) => a.label)], true);
  for (const h of data.heaps) row([h.framework, ...SHOWN.map((a) => ((t) => (t ? `${t.twice} of ${t.runs} runs paid twice` : 'can’t be built'))(h.arms[a.id]))]);
}
