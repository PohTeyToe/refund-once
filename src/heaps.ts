// The last storey: for each guard, every coin Ada should never have had, and Ada on top of them. The heaps
// are counted from data/, framework by framework, so a new one there only makes them higher.
import data from 'virtual:page-data';
import { C, clamp, el, mix, type P, reduced, set, word } from './draw.ts';
import { ARMS } from './guards.ts';

type Coin = { e: Element; layer: number; at: P; from: P; to: P; wait: number };
type Heap = { x: number; coins: Coin[]; ada: Element; belly: Element; mouth: Element; dots: Element[]; top: number; y: number; v: number };

export function heapRoom(root: HTMLElement) {
  const svg = root.querySelector('svg')!;
  const names = [...root.querySelectorAll<HTMLButtonElement>('.names button')];
  const labels = [...root.querySelectorAll<HTMLElement>('.guards li')];
  let only = -1; // the one framework on show, or all of them
  let heaps: Heap[] = [];
  let u = 100, floor = 0, d = 10, across = 1, gaze: P | null = null;

  const layers = (arm: string) => data.heaps.map((h) => h.arms[arm]);
  /** What Ada's belly says: the runs that paid twice, or a dash where this guard can't be built. */
  const count = (arm: string) => {
    const known = layers(arm).filter((t, i) => t && (only < 0 || i === only));
    return known.length ? String(known.reduce((n, t) => n + t!.twice, 0)) : '–';
  };

  function build() {
    const r = root.getBoundingClientRect();
    if (!r.width) return;
    floor = root.querySelector('.ground')!.getBoundingClientRect().top - r.top;
    svg.replaceChildren();
    set(svg, { viewBox: `0 0 ${r.width} ${floor + 10}` });
    svg.style.height = `${floor + 10}px`;
    const slots = labels.map((l) => l.getBoundingClientRect());
    const w = Math.min(slots[0].width * 0.92, 250);
    u = clamp(floor * 0.27, 70, Math.min(170, w * 1.35));
    // The coins are as big as the highest heap allows.
    const most = Math.max(...ARMS.map((a) => layers(a.id).reduce((n, t) => n + (t?.twice ?? 0), 0)), 1);
    const room = floor - u * 1.25 - 30;
    for (d = 34; d > 4 && Math.ceil(most / Math.floor(w / d)) * d * 0.8 > room; d -= 0.5);
    across = Math.max(1, Math.floor(w / d));

    heaps = ARMS.map((arm, a) => {
      const x = slots[a].left - r.left + slots[a].width / 2;
      const pile = el(svg, 'g', { fill: C.yellow, stroke: C.ink, 'stroke-width': Math.max(0.8, d * 0.07) });
      const coins = layers(arm.id).flatMap((t, layer) =>
        Array.from({ length: t?.twice ?? 0 }, (_, i): Coin => ({ e: el(pile, 'circle', { r: d * 0.5 }), layer, at: [0, 0], from: [0, 0], to: [0, 0], wait: ((i * 37) % 100) / 260 })),
      );
      const ada = el(svg, 'g');
      for (const side of [-1, 1]) el(ada, 'path', { fill: 'none', stroke: C.red, 'stroke-width': 0.085, 'stroke-linecap': 'round', d: `M${side * 0.15} -.5Q${side * 0.42} -.52 ${side * 0.36} -.22` });
      el(ada, 'circle', { cx: -0.02, cy: -0.98, r: 0.085, fill: C.ink });
      el(ada, 'path', { fill: C.red, d: 'M-.3 0C-.3-.35-.21-.4-.21-.714A.21 .216 0 0 1 .21-.714C.21-.4 .3-.35 .3 0Z' });
      el(ada, 'path', { fill: C.ink, d: 'M-.216-.69A.216 .24 0 0 1 .216-.69Q.15-.84-.03-.804-.15-.78-.216-.69Z' });
      const dots = [-1, 1].map((side) => {
        el(ada, 'ellipse', { cx: side * 0.081, cy: -0.67, rx: 0.048, ry: 0.055, fill: C.cream });
        return el(ada, 'circle', { cx: side * 0.081, cy: -0.67, r: 0.025, fill: C.ink });
      });
      const mouth = el(ada, 'path', { 'stroke-width': 0.018, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      return { x, coins, ada, belly: word(ada, '', C.cream), mouth, dots, top: 0, y: 0, v: 0 };
    });
    el(svg, 'path', { d: `M0 ${floor + 5}H${r.width}`, stroke: C.ink, 'stroke-width': 10 });
    show(false);
  }

  /** Stacks the chosen framework's coins from the floor up. The others drop out below it. */
  function stack(h: Heap, a: number) {
    let n = 0;
    for (const c of h.coins) {
      c.from = [...c.at];
      if (only >= 0 && c.layer !== only) {
        c.to = [c.at[0], floor + d * 2];
        continue;
      }
      const row = Math.floor(n / across), jitter = Math.sin(n * 12.9898 + a * 78.2) * 0.22;
      const x = h.x + ((n % across) - (across - 1) / 2 + (row % 2 ? 0.25 : -0.25) + jitter) * d * 0.98;
      if (c.at[1] > floor) c.from = [x, floor + d * 2];
      c.to = [x, floor - d * 0.5 - row * d * 0.8];
      n++;
    }
    h.top = n ? Math.ceil(n / across) * d * 0.8 + d * 0.1 : 0;
  }

  let round = 0;
  function show(move = true) {
    const mine = ++round;
    heaps.forEach((h, a) => {
      stack(h, a);
      const n = count(ARMS[a].id), rich = Number(n) > 0;
      h.belly.textContent = n;
      set(h.belly, { y: -0.17, 'font-size': n.length > 3 ? 0.16 : 0.2 });
      set(h.mouth, { d: rich ? 'M-.07-.57Q0-.4 .07-.57Z' : 'M-.04-.57Q0-.535 .04-.57', fill: rich ? C.ink : 'none', stroke: rich ? C.ink : C.cream });
      labels[a].classList.toggle('none', n === '–');
    });
    names.forEach((b, i) => b.setAttribute('aria-pressed', String(i - 1 === only)));
    if (!move || reduced()) {
      for (const h of heaps) {
        for (const c of h.coins) c.at = c.to;
        Object.assign(h, { y: h.top, v: 0 });
      }
      return draw();
    }
    const t0 = performance.now();
    let last = t0;
    const step = (now: number) => {
      if (mine !== round) return;
      const t = (now - t0) / 1000, dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      let moving = t < 0.9;
      for (const h of heaps) {
        let carried = 0; // how high the coins still reach on their way
        for (const c of h.coins) {
          const k = clamp((t - c.wait) / 0.42), fall = c.to[1] > c.from[1] ? k * k : 1 - (1 - k) ** 2;
          c.at = [mix(c.from[0], c.to[0], k), mix(c.from[1], c.to[1], fall)];
          if (c.to[1] <= floor) carried = Math.max(carried, Math.min(h.top, floor - c.at[1] + d * 0.4));
        }
        // Ada has her own weight: she comes down after the coins and bounces a little.
        h.v -= u * 26 * dt;
        h.y += h.v * dt;
        if (h.y < carried) {
          h.y = carried;
          h.v = h.v < -u * 1.2 ? -h.v * 0.32 : 0;
        }
        if (h.v || h.y !== h.top) moving = true;
      }
      draw();
      if (moving && t < 4) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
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
    look();
  }

  names.forEach((b, i) =>
    b.addEventListener('click', () => {
      only = i - 1;
      show();
    }),
  );
  root.addEventListener('pointermove', (e) => {
    const r = root.getBoundingClientRect();
    gaze = [e.clientX - r.left, e.clientY - r.top];
    look();
  }, { passive: true });
  // Poke Ada and she jumps.
  svg.addEventListener('pointerdown', (e) => {
    const x = e.clientX - root.getBoundingClientRect().left;
    const h = heaps.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
    if (reduced()) return;
    h.v = u * 5;
    show();
  });
  new ResizeObserver(build).observe(root);
  document.fonts.ready.then(build);
}

/** The same picture for people who can't see it: a real table. */
export function heapTable(table: HTMLTableElement) {
  const row = (cells: string[], head = false) => {
    const tr = table.insertRow();
    cells.forEach((text, i) => {
      const c = document.createElement(head || !i ? 'th' : 'td');
      if (c.tagName === 'TH') c.scope = head ? 'col' : 'row';
      c.textContent = text;
      tr.append(c);
    });
  };
  row(['Framework', ...ARMS.map((a) => a.label)], true);
  for (const h of data.heaps) row([h.framework, ...ARMS.map((a) => ((t) => (t ? `${t.twice} of ${t.runs} runs paid twice` : 'can’t be built'))(h.arms[a.id]))]);
}
