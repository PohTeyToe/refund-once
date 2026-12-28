// The last storey: for each guard, every coin Ada should never have had, and Ada on top of them. Counted
// from data/, so another framework there only makes the heaps higher. The cord lets them all pay again.
import data from 'virtual:page-data';
import { C, clamp, el, mix, type P, reduced, set, word } from './draw.ts';
import { SHOWN } from './page-data.ts';
import { Pull } from './pull.ts';

type Coin = { e: Element; at: P; to: P; wait: number };
type Heap = { x: number; coins: Coin[]; ada: Element; dots: Element[]; top: number; y: number; v: number };

const known = (arm: string) => data.heaps.map((h) => h.arms[arm]).filter((t) => t !== null);
const total = (arm: string, k: 'runs' | 'twice') => known(arm).reduce((n, t) => n + t[k], 0);

export function heapRoom(root: HTMLElement) {
  const svg = root.querySelector('svg')!;
  const labels = [...root.querySelectorAll<HTMLElement>('.guards li')];
  const cordG = el(svg, 'g');
  const pileG = el(svg, 'g');
  let heaps: Heap[] = [];
  let u = 100, floor = 0, d = 10, gaze: P | null = null;

  SHOWN.forEach((a, i) => (labels[i].querySelector('span')!.textContent = `of ${total(a.id, 'runs').toLocaleString('en')} runs`));

  function build() {
    const r = root.getBoundingClientRect();
    if (!r.width) return;
    floor = root.querySelector('.ground')!.getBoundingClientRect().top - r.top;
    pileG.replaceChildren();
    set(svg, { viewBox: `0 0 ${r.width} ${floor + 10}` });
    svg.style.height = `${floor + 10}px`;
    const slots = labels.map((l) => l.getBoundingClientRect());
    const w = Math.min(slots[0].width * 0.84, 300);
    u = clamp(floor * 0.27, 70, Math.min(170, w * 1.25));
    // The coins are as big as the highest heap allows.
    const most = Math.max(...SHOWN.map((a) => total(a.id, 'twice')), 1);
    const room = floor - u * 1.25 - 24;
    for (d = 34; d > 4 && Math.ceil(most / Math.floor(w / d)) * d * 0.8 > room; d -= 0.5);
    const across = Math.max(1, Math.floor(w / d));

    heaps = SHOWN.map((arm, a) => {
      const x = slots[a].left - r.left + slots[a].width / 2, n = total(arm.id, 'twice');
      const pile = el(pileG, 'g', { fill: C.yellow, stroke: C.ink, 'stroke-width': Math.max(0.8, d * 0.07) });
      const coins = Array.from({ length: n }, (_, i): Coin => {
        const row = Math.floor(i / across), jitter = Math.sin(i * 12.9898 + a * 78.2) * 0.22;
        const to: P = [x + ((i % across) - (across - 1) / 2 + (row % 2 ? 0.25 : -0.25) + jitter) * d * 0.98, floor - d * 0.5 - row * d * 0.8];
        return { e: el(pile, 'circle', { r: d * 0.5 }), at: to, to, wait: (i / most) * 0.9 + ((i * 37) % 100) / 700 };
      });
      const ada = el(pileG, 'g');
      for (const side of [-1, 1]) el(ada, 'path', { fill: 'none', stroke: C.red, 'stroke-width': 0.085, 'stroke-linecap': 'round', d: `M${side * 0.15} -.5Q${side * 0.42} -.52 ${side * 0.36} -.22` });
      el(ada, 'circle', { cx: -0.02, cy: -0.98, r: 0.085, fill: C.ink });
      el(ada, 'path', { fill: C.red, d: 'M-.3 0C-.3-.35-.21-.4-.21-.714A.21 .216 0 0 1 .21-.714C.21-.4 .3-.35 .3 0Z' });
      el(ada, 'path', { fill: C.ink, d: 'M-.216-.69A.216 .24 0 0 1 .216-.69Q.15-.84-.03-.804-.15-.78-.216-.69Z' });
      const dots = [-1, 1].map((side) => {
        el(ada, 'ellipse', { cx: side * 0.081, cy: -0.67, rx: 0.048, ry: 0.055, fill: C.cream });
        return el(ada, 'circle', { cx: side * 0.081, cy: -0.67, r: 0.025, fill: C.ink });
      });
      el(ada, 'path', { 'stroke-width': 0.018, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d: n ? 'M-.07-.57Q0-.4 .07-.57Z' : 'M-.04-.57Q0-.535 .04-.57', fill: n ? C.ink : 'none', stroke: n ? C.ink : C.cream });
      set(word(ada, String(n), C.cream), { y: -0.17, 'font-size': n > 999 ? 0.16 : 0.2 });
      const top = n ? Math.ceil(n / across) * d * 0.8 + d * 0.1 : 0;
      return { x, coins, ada, dots, top, y: top, v: 0 };
    });
    el(pileG, 'path', { d: `M0 ${floor + 5}H${r.width}`, stroke: C.ink, 'stroke-width': 10 });
    pour = Infinity;
    cord.measure(r);
    draw();
  }

  // ---- movement: the coins drop out through the floor, then every run pays its coin again
  let pour = Infinity, last = 0, running = false;
  const wake = () => {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(step);
  };
  function step(now: number) {
    const dt = clamp((now - last) / 1000, 0.001, 0.033), t = (now - pour) / 1000;
    last = now;
    let moving = cord.step(dt);
    for (const h of heaps) {
      let carried = 0; // how high the coins reach by now
      for (const c of h.coins) {
        if (t < 0) c.at = c.to;
        else if (t < 0.4) c.at = [c.to[0], c.to[1] + (t / 0.4) ** 2 * (h.top + d * 2)];
        else {
          const k = clamp((t - 0.45 - c.wait) / 0.5);
          c.at = [c.to[0], mix(-d * 2, c.to[1], k * k)];
          if (k < 1) moving = true;
        }
        if (c.at[1] <= c.to[1] + 0.5 && c.at[1] > c.to[1] - d) carried = Math.max(carried, Math.min(h.top, floor - c.to[1] + d * 0.4));
      }
      if (t >= 0 && t < 0.45) moving = true;
      // Ada has her own weight: she sinks with the coins, rides up on the new ones and bounces a little.
      h.v -= u * 26 * dt;
      h.y += h.v * dt;
      if (h.y < carried) {
        h.y = carried;
        h.v = h.v < -u * 1.2 ? -h.v * 0.32 : 0;
      }
      if (!h.v && Math.abs(h.y - h.top) < 0.5) h.y = h.top;
      else moving = true;
    }
    draw();
    if (moving) requestAnimationFrame(step);
    else running = false;
  }
  function look() {
    for (const h of heaps) {
      const [dx, dy] = gaze ? [gaze[0] - h.x, gaze[1] - (floor - h.y - u * 0.67)] : [0, h.top ? 1 : 0];
      const far = Math.max(u * 0.5, Math.hypot(dx, dy));
      h.dots.forEach((e, i) => set(e, { cx: (i ? 1 : -1) * 0.081 + (dx / far) * 0.021, cy: -0.67 + (dy / far) * 0.028 }));
    }
  }
  function draw() {
    for (const h of heaps) {
      for (const c of h.coins) set(c.e, { cx: c.at[0], cy: c.at[1] });
      set(h.ada, { transform: `translate(${h.x} ${floor - h.y}) scale(${u})` });
    }
    cord.draw();
    look();
  }

  const cord = new Pull(root.querySelector('.cord')!, cordG, () => (pour = reduced() ? -Infinity : performance.now()), wake);
  if (reduced()) pour = Infinity;

  root.addEventListener('pointermove', (e) => {
    const r = root.getBoundingClientRect();
    gaze = [e.clientX - r.left, e.clientY - r.top];
    look();
  }, { passive: true });
  // Poke Ada and she jumps.
  svg.addEventListener('click', (e) => {
    const x = e.clientX - root.getBoundingClientRect().left;
    const h = heaps.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
    if (reduced()) return;
    h.v = u * 5;
    wake();
  });
  new ResizeObserver(build).observe(root);
  document.fonts.ready.then(build);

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
