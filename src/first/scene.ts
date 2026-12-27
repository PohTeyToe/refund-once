// The drawing: Ada, the payment slot, the lever, the agent and its trapdoor. Sizes come from the page's own
// boxes (style.css), so a resize only has to measure again.
const motion = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => motion.matches;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type P = [number, number];
const C = { pink: '#ffb4cd', red: '#c3122f', blue: '#1b3bff', yellow: '#ffd21f', ink: '#26060f', cream: '#fff3ea' };
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const out = (t: number) => 1 - (1 - t) ** 3;
const back = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixP = (a: P, b: P, t: number): P => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

const NS = 'http://www.w3.org/2000/svg';
function el(parent: Element, tag: string, attrs: Record<string, string | number> = {}) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  parent.append(e);
  return e;
}
const set = (e: Element, attrs: Record<string, string | number>) => {
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
};

/** An arm of fixed length: a slack curve that straightens as the hand gets far away. */
function arm(a: P, b: P, len: number, side: number) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const d = Math.hypot(dx, dy) || 1;
  const sag = (Math.sqrt(Math.max(0, len * len - d * d)) / 2) * 1.15;
  const [nx, ny] = [(-dy / d) * side, (dx / d) * side];
  return `M${a[0]} ${a[1]}Q${(a[0] + b[0]) / 2 + nx * sag} ${(a[1] + b[1]) / 2 + ny * sag} ${b[0]} ${b[1]}`;
}

type Disc = { at: P; spin: number; held: 0 | 1 | null; g: Element };

export function createScene(root: HTMLElement, lever: HTMLButtonElement) {
  const svg = document.getElementById('scene')!;
  const q = (s: string) => root.querySelector(s)!.getBoundingClientRect();
  const L = { w: 0, h: 0, floor: 0, x: 0, half: 0, H: 0, ada: 0, slot: [0, 0] as P, lever: 0, knob: 0, box: { x: 0, y: 0, s: 0 }, small: false };

  // ---- parts, back to front
  const clip = el(el(svg, 'defs'), 'clipPath', { id: 'open' });
  const clipRect = el(clip, 'path');
  const box = el(svg, 'path', { fill: 'none', stroke: C.ink, 'stroke-linejoin': 'round' });
  const mark = el(svg, 'path', { fill: 'none', stroke: C.blue, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 2' });
  const slotG = el(svg, 'g');
  const slotName = el(slotG, 'text', { 'text-anchor': 'middle', fill: C.ink });
  slotName.textContent = 'Payments';
  const slotHole = el(slotG, 'rect', { fill: C.ink });
  const slotSays = el(slotG, 'text', { 'text-anchor': 'middle', fill: C.yellow });
  const tally = el(slotG, 'g');
  const heap = el(svg, 'g');
  const adaG = el(svg, 'g');
  const leverG = el(svg, 'g');
  const pole = el(leverG, 'path', { stroke: C.ink, 'stroke-linecap': 'round' });
  const foot = el(leverG, 'path', { fill: C.ink });
  const knob = el(leverG, 'circle', { fill: C.red });
  const pullText = el(leverG, 'text', { 'text-anchor': 'middle', fill: C.cream });
  pullText.textContent = 'PULL';
  const agentG = el(svg, 'g', { 'clip-path': 'url(#open)' });
  const discs = el(svg, 'g');
  const floorL = el(svg, 'path', { stroke: C.ink });
  const doorL = el(svg, 'path', { stroke: C.ink });
  const doorR = el(svg, 'path', { stroke: C.ink });
  const press = el(svg, 'rect', { fill: 'transparent', class: 'press' });

  // ---- the agent
  const A = {
    on: true, x: 0, y: 0, rot: 0, sx: 1, sy: 1, look: [0, 0] as P, wide: 1, lid: 0, mouth: 0,
    left: [-0.3, -0.18] as P, right: [0.3, -0.18] as P, // hands, in body heights from the feet
    grip: null as null | P, // the right hand on the wall instead, in page pixels
    touch: null as null | P, // the left hand on the slot
    brush: 0, step: 0,
  };
  const armL = el(agentG, 'path', { fill: 'none', stroke: C.blue, 'stroke-linecap': 'round' });
  const armR = el(agentG, 'path', { fill: 'none', stroke: C.blue, 'stroke-linecap': 'round' });
  const brush = el(agentG, 'path', { stroke: C.ink, 'stroke-linecap': 'round' });
  const body = el(agentG, 'g');
  const legL = el(body, 'path', { fill: C.ink });
  const legR = el(body, 'path', { fill: C.ink });
  const torso = el(body, 'path', { fill: C.blue });
  const chest = el(body, 'text', { 'text-anchor': 'middle', fill: C.cream });
  chest.textContent = 'AGENT';
  const eyes = [-1, 1].map(() => [el(body, 'ellipse', { fill: C.cream }), el(body, 'circle', { fill: C.ink })]);
  const mouth = el(body, 'path', { fill: 'none', stroke: C.cream, 'stroke-linecap': 'round' });

  // ---- Ada
  const Ada = { joy: 0, hop: 0, lift: [0, 0], look: [1, -0.1] as P };
  const adaArms = [0, 1].map(() => el(adaG, 'path', { fill: 'none', stroke: C.red, 'stroke-linecap': 'round' }));
  const adaBun = el(adaG, 'circle', { fill: C.ink });
  const adaBody = el(adaG, 'path', { fill: C.red });
  const adaHair = el(adaG, 'path', { fill: C.ink });
  const adaEyes = [0, 1].map(() => [el(adaG, 'ellipse', { fill: C.cream }), el(adaG, 'circle', { fill: C.ink })]);
  const adaMouth = el(adaG, 'path', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const adaName = el(adaG, 'text', { 'text-anchor': 'middle', fill: C.cream });
  adaName.textContent = 'ADA';

  const S = { door: 0, lever: 0, tick: 0, slotOpen: 0, shake: 0, heap: 0, heapHop: 0, wiggle: 0, glow: 0 };
  let money: Disc[] = [];
  let paidCount = 0;
  let blinkAt = 2000;

  function measure() {
    const r = root.getBoundingClientRect();
    const [gl, gr, b] = [q('.ground.left'), q('.ground.right'), q('.wall .box')];
    L.w = r.width;
    L.h = r.height;
    L.floor = gl.top - r.top;
    L.x = (gl.right + gr.left) / 2 - r.left;
    L.half = (gr.left - gl.right) / 2;
    L.H = L.half / 0.31;
    L.small = getComputedStyle(root.querySelector('.wall span')!).display === 'block';
    if (L.small) L.H = L.half / 0.3;
    L.ada = L.small ? L.H * 0.44 : L.w * 0.137;
    L.lever = L.small ? mix(L.ada + L.H * 0.36, L.x - L.half, 0.52) : L.w * 0.452;
    L.slot = [L.small ? L.lever : L.w * 0.335, L.floor - L.H * (L.small ? 0.94 : 0.8)];
    L.knob = L.small ? Math.max(30, L.H * 0.17) : L.H * 0.17;
    L.box = { x: b.left - r.left, y: b.top - r.top, s: b.width };
    if (!A.on || A.x === 0 || !busy) A.x = L.x;
    svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
    const lh = leverHeight();
    Object.assign(lever.style, { left: `${L.lever - L.knob * 1.25}px`, top: `${L.floor - lh - L.knob * 1.2}px`, width: `${L.knob * 2.5}px`, height: `${lh + L.knob * 1.2}px` });
    set(press, { x: L.x - L.half, y: L.floor - L.H * 1.05, width: L.half * 2, height: L.H * 1.05 + 40 });
    draw(performance.now());
  }
  const leverHeight = () => L.H * (L.small ? 0.52 : 0.6);

  const discR = () => L.H * (L.small ? 0.205 : 0.185);
  const palm = (i: number): P => {
    const u = L.H, up = Ada.lift[i];
    const dir = i ? 1 : -1;
    return [L.ada + dir * u * mix(L.small ? 0.37 : 0.42, L.small ? 0.215 : 0.4, up), L.floor - u * mix(0.3, L.small ? 1.1 : 0.74, up) - Ada.hop * u];
  };

  function draw(now: number) {
    const u = L.H, still = reduced();
    const t = still ? 0 : now / 1000;
    const shake = S.shake * Math.sin(now / 14) * 6;
    svg.style.transform = shake ? `translateY(${shake}px)` : '';
    const line = Math.max(8, u * 0.035);

    // floor and door
    const fy = L.floor + line / 2;
    set(floorL, { d: `M0 ${fy}H${L.x - L.half}M${L.x + L.half} ${fy}H${L.w}`, 'stroke-width': line });
    const sw = S.door * 1.5, leaf = L.half - 1.5;
    set(doorL, { d: `M${L.x - L.half} ${fy}l${Math.cos(sw) * leaf} ${Math.sin(sw) * leaf}`, 'stroke-width': line });
    set(doorR, { d: `M${L.x + L.half} ${fy}l${-Math.cos(sw) * leaf} ${Math.sin(sw) * leaf}`, 'stroke-width': line });
    set(clipRect, { d: `M0 0H${L.w}V${L.floor + 1}H${L.x + L.half}V${L.h + u}H${L.x - L.half}V${L.floor + 1}H0Z` });

    // box and tick
    const b = L.box, bw = b.s * 0.11;
    set(box, { d: `M${b.x + bw / 2} ${b.y + bw / 2}h${b.s - bw}v${b.s - bw}h${bw - b.s}z`, 'stroke-width': bw * (1 + S.glow * 0.5), fill: S.glow > 0.02 ? C.yellow : 'none', 'fill-opacity': S.glow });
    set(mark, { d: `M${b.x + b.s * 0.2} ${b.y + b.s * 0.5}L${b.x + b.s * 0.45} ${b.y + b.s * 0.78}L${b.x + b.s * 1.12} ${b.y - b.s * 0.16}`, 'stroke-width': bw * 1.7, 'stroke-dashoffset': 1 - S.tick, opacity: S.tick ? 1 : 0 });

    // slot
    const [sx, sy] = L.slot, sW = discR() * (L.small ? 2.5 : 3.1), sH = u * 0.13 + S.slotOpen * u * 0.05;
    set(slotHole, { x: sx - sW / 2, y: sy - sH / 2, width: sW, height: sH, rx: u * 0.04 });
    set(slotName, { x: sx, y: sy - u * 0.13, 'font-size': L.small ? 14 : u * 0.068, 'font-weight': 700, 'font-family': 'Schibsted' });
    set(slotSays, { x: sx, y: sy + u * 0.035, 'font-size': L.small ? 15 : u * 0.095, 'font-family': 'Dela' });
    while (tally.childElementCount < paidCount) el(tally, 'circle', { fill: C.yellow, stroke: C.ink });
    while (tally.childElementCount > paidCount) tally.lastElementChild!.remove();
    [...tally.children].forEach((c, i) => set(c, { cx: sx + (i - (paidCount - 1) / 2) * u * 0.1, cy: sy + u * 0.14, r: u * 0.034, 'stroke-width': u * 0.014 }));

    // lever
    const la = S.lever * (L.small ? 0.55 : 0.68) + S.wiggle * Math.sin(now / 45) * 0.09;
    const lh = leverHeight(), base: P = [L.lever, L.floor];
    const tip: P = [base[0] + Math.sin(la) * lh * 0.9, base[1] - Math.cos(la) * lh];
    set(pole, { d: `M${base[0]} ${base[1]}L${tip[0]} ${tip[1]}`, 'stroke-width': u * 0.05 });
    set(foot, { d: `M${base[0] - u * 0.13} ${base[1] + 1}a${u * 0.13} ${u * 0.13} 0 0 1 ${u * 0.26} 0z` });
    set(knob, { cx: tip[0], cy: tip[1], r: L.knob });
    set(pullText, { x: tip[0], y: tip[1] + L.knob * 0.17, 'font-size': L.knob * 0.48, 'font-family': 'Dela' });

    drawAda(t);
    drawAgent(t, now);

    // dropped agents, feet up at the bottom of the shaft
    while (heap.childElementCount < S.heap) {
      const g = el(heap, 'g');
      el(g, 'path', { fill: C.blue, d: 'M-.2 1V.13a.2 .14 0 0 1 .4 0V1z' });
      el(g, 'path', { fill: C.ink, d: 'M-.17 .06v-.1a.075 .075 0 0 1 .15 0v.1zM.02 .06v-.1a.075 .075 0 0 1 .15 0v.1z' });
    }
    [...heap.children].forEach((g, i, all) => {
      const last = i === all.length - 1, k = i % 3;
      const y = L.h - u * (0.1 + 0.055 * Math.min(i, 5)) - (last ? S.heapHop * u * 0.12 : 0);
      set(g, { transform: `translate(${L.x + [0, -0.07, 0.07][k] * u} ${y}) rotate(${[7, -13, 16][k]}) scale(${u * 0.9})` });
    });

    for (const d of money) {
      const at = d.held === null ? d.at : ((p) => [p[0], p[1] - discR() * 0.75] as P)(palm(d.held));
      const c = d.held === null ? Math.cos(d.spin) : 1, r = discR();
      set(d.g, { transform: `translate(${at[0]} ${at[1]}) scale(${Math.max(0.08, Math.abs(c)) * r} ${r})` });
    }
  }

  function drawAda(t: number) {
    const u = L.H, x = L.ada, y = L.floor - Ada.hop * u, w = u * 0.3, top = y - u * 0.93 - Math.sin(t * 2.1) * u * 0.006;
    [0, 1].forEach((i) => {
      const dir = i ? 1 : -1;
      set(adaArms[i], { d: arm([x + dir * w * 0.72, y - u * 0.5], palm(i), u * (L.small ? mix(0.36, 0.7, Ada.lift[i]) : mix(0.6, 0.46, Ada.lift[i])), -dir * mix(1, L.small ? 1 : -1, Ada.lift[i])), 'stroke-width': u * 0.085 });
    });
    set(adaBun, { cx: x - u * 0.02, cy: top - u * 0.05, r: u * 0.085 });
    set(adaBody, { d: `M${x - w} ${y}C${x - w} ${y - u * 0.35} ${x - w * 0.7} ${y - u * 0.4} ${x - w * 0.7} ${top + w * 0.72}A${w * 0.7} ${w * 0.72} 0 0 1 ${x + w * 0.7} ${top + w * 0.72}C${x + w * 0.7} ${y - u * 0.4} ${x + w} ${y - u * 0.35} ${x + w} ${y}Z` });
    set(adaHair, { d: `M${x - w * 0.72} ${top + w * 0.8}A${w * 0.72} ${w * 0.8} 0 0 1 ${x + w * 0.72} ${top + w * 0.8}Q${x + w * 0.5} ${top + w * 0.3} ${x - w * 0.1} ${top + w * 0.42}Q${x - w * 0.5} ${top + w * 0.5} ${x - w * 0.72} ${top + w * 0.8}Z` });
    adaEyes.forEach(([white, dot], i) => {
      const ex = x + (i ? 1 : -1) * w * 0.27 + Ada.look[0] * u * 0.012, ey = top + u * 0.26, r = u * (0.045 + 0.014 * Ada.joy);
      set(white, { cx: ex, cy: ey, rx: r, ry: r * 1.15 });
      set(dot, { cx: ex + Ada.look[0] * r * 0.4, cy: ey + Ada.look[1] * r * 0.5, r: r * 0.52 });
    });
    const m = u * mix(0.04, 0.075, Ada.joy), my = top + u * 0.36;
    set(adaMouth, { d: `M${x - m} ${my}Q${x} ${my + m * mix(0.9, 2.6, Ada.joy)} ${x + m} ${my}${Ada.joy > 0.5 ? 'Z' : ''}`, fill: Ada.joy > 0.5 ? C.ink : 'none', stroke: Ada.joy > 0.5 ? C.ink : C.cream, 'stroke-width': u * 0.018 });
    set(adaName, { x, y: y - u * 0.16, 'font-size': u * 0.12, 'font-family': 'Dela' });
  }

  function drawAgent(t: number, now: number) {
    agentG.setAttribute('visibility', A.on ? 'visible' : 'hidden');
    if (!A.on) return;
    const u = L.H, w = u * 0.21;
    const breathe = Math.sin(t * 2.6) * 0.008;
    const rad = (A.rot * Math.PI) / 180, bob = Math.abs(Math.sin(A.step * Math.PI)) * u * 0.035;
    // body heights from the feet, to page pixels
    const px = ([hx, hy]: P): P => {
      const [X, Y] = [hx * u * A.sx, hy * u * A.sy];
      return [A.x + X * Math.cos(rad) - Y * Math.sin(rad), A.y + L.floor - bob + X * Math.sin(rad) + Y * Math.cos(rad)];
    };
    set(body, { transform: `translate(${A.x} ${A.y + L.floor - bob}) rotate(${A.rot + Math.sin(A.step * Math.PI) * 3}) scale(${A.sx} ${A.sy})` });
    const step = Math.sin(A.step * Math.PI) * u * 0.05;
    [legL, legR].forEach((l, i) => {
      const x = (i ? 1 : -1) * w * 0.45, lift = Math.max(0, i ? step : -step);
      set(l, { d: `M${x - w * 0.36} ${bob - lift}v${-u * 0.1}h${w * 0.72}v${u * 0.1}z` });
    });
    const top = -u * (0.985 + breathe);
    set(torso, { d: `M${-w} ${-u * 0.055}V${top + w}A${w} ${w} 0 0 1 ${w} ${top + w}V${-u * 0.055}Z` });
    set(chest, { y: -u * 0.26, 'font-size': u * 0.074, 'font-family': 'Dela' });
    if (now > blinkAt + 130) blinkAt = now + 1800 + Math.random() * 2600;
    const lid = Math.max(A.lid, !reduced() && now > blinkAt && A.wide < 1.1 ? 1 : 0);
    eyes.forEach(([white, dot], i) => {
      const r = u * 0.058 * A.wide, x = (i ? 1 : -1) * u * 0.078 + A.look[0] * u * 0.03, y = top + u * 0.25 + A.look[1] * u * 0.028;
      set(white, { cx: x, cy: y, rx: r, ry: Math.max(r * 0.12, r * 1.18 * (1 - lid)) });
      set(dot, { cx: x + A.look[0] * r * 0.45, cy: y + A.look[1] * r * 0.55, r: lid > 0.5 ? 0 : (r * 0.5) / Math.sqrt(A.wide) });
    });
    const mw = u * 0.04, my = top + u * 0.375, open = A.mouth;
    set(mouth, { d: open < 0 ? `M${-mw * 0.6} ${my}a${mw * 0.6} ${-mw * open} 0 1 0 ${mw * 1.2} 0a${mw * 0.6} ${-mw * open} 0 1 0 ${-mw * 1.2} 0` : `M${-mw} ${my}Q0 ${my + mw * 1.8 * open} ${mw} ${my}`, 'stroke-width': u * 0.018 });

    const shL = px([-0.17, -0.47]), shR = px([0.17, -0.47]);
    const handL = A.touch ?? px(A.left), handR = A.grip ?? px(A.right);
    const reach = Math.hypot(handR[0] - shR[0], handR[1] - shR[1]);
    set(armL, { d: arm(shL, handL, u * 0.42, -1), 'stroke-width': u * 0.075 });
    set(armR, { d: arm(shR, handR, Math.max(u * 0.42, A.grip ? reach * 1.12 : 0), A.grip ? -1 : 1), 'stroke-width': u * 0.075 });
    set(brush, { d: `M${handR[0]} ${handR[1]}l${-u * 0.07} ${-u * 0.1}`, 'stroke-width': u * 0.04, opacity: A.brush });
  }

  // ---- time
  let busy = 0;
  let last = 0;
  const live = new Set<(now: number) => void>();
  function frame(now: number) {
    for (const f of [...live]) f(now);
    // Idle breathing runs at half rate; it needs no more.
    if (live.size || now - last > 30) {
      draw(now);
      last = now;
    }
    if (live.size || (!reduced() && visible)) requestAnimationFrame(frame);
    else running = false;
  }
  let running = false, visible = true;
  const wake = () => {
    if (running) return;
    running = true;
    requestAnimationFrame(frame);
  };
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    wake();
  }).observe(root);

  let life = 0; // the agent's own movements stop when this changes, the money's don't
  function tween(ms: number, f: (t: number) => void, own = true, curve = ease) {
    const mine = life;
    if (reduced()) {
      // No movement: land on the result and leave time to read it.
      if (!own || mine === life) f(1);
      wake();
      return sleep(Math.min(ms, 450));
    }
    busy++;
    return new Promise<void>((done) => {
      const t0 = performance.now();
      const run = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - t0) / ms));
        const dead = own && mine !== life;
        if (!dead) f(curve(t));
        if (t === 1 || dead) {
          live.delete(run);
          busy--;
          done();
        }
      };
      live.add(run);
      wake();
    });
  }
  /** Moves any of the agent's numbers and pairs to new values together. */
  function pose(ms: number, to: Partial<typeof A>, curve = ease) {
    const from = { ...A } as Record<string, any>;
    return tween(ms, (t) => {
      for (const k in to) {
        const [a, b] = [from[k], (to as Record<string, any>)[k]];
        (A as Record<string, any>)[k] = typeof b === 'number' ? mix(a, b, t) : Array.isArray(b) && Array.isArray(a) ? mixP(a as P, b as P, t) : b;
      }
    }, true, curve);
  }
  const u = () => L.H;
  const shoulder = (side: number): P => [A.x + side * 0.3 * u(), L.floor - 0.18 * u()];
  const boxHand = (): P => [L.box.x + L.box.s * 0.2 + u() * 0.07, L.box.y + L.box.s * 0.5 + u() * 0.1];

  async function deliver() {
    const i = Math.min(paidCount, 1) as 0 | 1;
    const hand = (i ? 0 : 1) as 0 | 1;
    const g = el(discs, 'g');
    el(g, 'circle', { r: 1, fill: C.yellow, stroke: C.ink, 'stroke-width': 0.075 });
    const label = el(g, 'text', { 'text-anchor': 'middle', y: 0.2, 'font-size': 0.57, 'font-family': 'Dela', fill: C.ink });
    label.textContent = '$32';
    const d: Disc = { at: [...L.slot], spin: Math.PI / 2, held: null, g };
    money.push(d);
    paidCount++;
    tween(500, (t) => (Ada.lift[hand] = t), false, back);
    await tween(780, (t) => {
      const to = palm(hand), end: P = [to[0], to[1] - discR() * 0.75];
      const p = mixP(L.slot, end, t);
      d.at = [p[0], p[1] - Math.sin(t * Math.PI) * u() * (L.small ? 0.25 : 0.32)];
      d.spin = Math.PI / 2 + t * Math.PI * 2.5;
      S.slotOpen = Math.max(0, 1 - t * 3);
    }, false, (t) => t);
    d.held = hand;
    Ada.look = [i ? -0.6 : 0.6, -0.9];
    const joy = i ? 1 : 0.35, was = Ada.joy;
    tween(420, (t) => {
      Ada.joy = mix(was, joy, Math.min(1, t * 2));
      Ada.hop = Math.sin(t * Math.PI) * (i ? 0.16 : 0.05);
    }, false, (t) => t);
  }

  let pulled = () => {};
  const scene = {
    onPull(f: () => void) {
      pulled = f;
    },
    ticked: () => S.tick === 1,
    paid: () => paidCount,

    /** The one who came back looks at the box, and so should the visitor. */
    async readBox() {
      await pose(260, { look: [0.75, -0.9] });
      if (reduced()) return sleep(900);
      await tween(760, (t) => (S.glow = Math.sin(t * Math.PI * 2) ** 2), true, (t) => t);
      S.glow = 0;
    },
    async read() {
      await pose(260, { look: [0.75, -0.9] });
      await sleep(reduced() ? 300 : 430);
    },
    async reach() {
      if (A.touch) return;
      A.touch = shoulder(-1);
      // The lever stands between them, so the arm goes over it.
      await pose(380, { touch: [L.slot[0] + discR() * 1.25, L.slot[1] + u() * 0.02], look: [-1, -0.3], rot: -4 });
    },
    async answer(text: string) {
      slotSays.textContent = '…';
      await sleep(420);
      slotSays.textContent = text;
      await tween(300, (t) => (S.slotOpen = Math.sin(t * Math.PI)));
      await sleep(650);
      if (text !== 'Paid') slotSays.textContent = '';
      else await pose(260, { look: [0, 0], mouth: 1 });
    },
    async pay() {
      const p = deliver();
      await pose(200, { look: [-1, -0.7] });
      await p;
      await pose(260, { touch: shoulder(-1), rot: 0, mouth: 0.6 });
      A.touch = null;
    },
    async lift() {
      if (A.touch) {
        await pose(240, { touch: shoulder(-1), rot: 0 });
        A.touch = null;
      }
      A.grip = shoulder(1);
      A.brush = 1;
      await pose(420, { grip: boxHand(), look: [0.9, -1], rot: 3 });
    },
    /** Brush over the empty box, for as long as the visitor needs. */
    async hover(ms: number) {
      const mine = life, t0 = performance.now();
      if (reduced()) while (mine === life) await sleep(120);
      busy++;
      await new Promise<void>((done) => {
        const run = (now: number) => {
          const t = now - t0;
          const home = boxHand();
          if (mine === life) A.grip = [home[0] + Math.sin(t / 60) * u() * 0.008, home[1] + Math.sin(t / 340) * u() * 0.02];
          // The lever asks to be pulled.
          S.wiggle = t % 2200 < 420 ? 1 : 0;
          if (mine !== life || t > ms) {
            S.wiggle = 0;
            live.delete(run);
            busy--;
            done();
          }
        };
        live.add(run);
        wake();
      });
    },
    /** Calls `saved` the moment the stroke is whole: from then on the next start can read it. */
    async tick(saved: () => void) {
      const b = L.box, off: P = [u() * 0.07, u() * 0.1];
      const path: P[] = [[b.x + b.s * 0.2, b.y + b.s * 0.5], [b.x + b.s * 0.45, b.y + b.s * 0.78], [b.x + b.s * 1.12, b.y - b.s * 0.16]];
      await tween(380, (t) => {
        S.tick = t;
        const p = t < 0.25 ? mixP(path[0], path[1], t / 0.25) : mixP(path[1], path[2], (t - 0.25) / 0.75);
        A.grip = [p[0] + off[0], p[1] + off[1]];
        if (t === 1) saved();
      });
      await pose(300, { grip: shoulder(1), rot: 0 });
      A.grip = null;
      A.brush = 0;
    },
    async done() {
      if (A.touch) {
        await pose(200, { touch: shoulder(-1) });
        A.touch = null;
      }
      await pose(260, { look: [-0.9, 0], mouth: 1, rot: 0 });
      await pose(180, { sy: 0.94, sx: 1.04 });
      await pose(260, { sy: 1, sx: 1 }, back);
    },
    async drop() {
      life++;
      if (S.tick < 1) S.tick = 0; // half a tick was never saved
      S.wiggle = 0;
      A.sx = A.sy = 1;
      S.shake = reduced() ? 0 : 1;
      tween(160, (t) => (S.lever = t), true, out);
      tween(260, (t) => (S.shake = reduced() ? 0 : 1 - t), true, out);
      await tween(150, (t) => (S.door = t), true, out);
      // The moment before gravity.
      const [hl, hr] = [A.touch, A.grip];
      A.touch = A.grip = null;
      if (hl) A.left = [(hl[0] - A.x) / u(), (hl[1] - L.floor) / u()];
      if (hr) A.right = [(hr[0] - A.x) / u(), (hr[1] - L.floor) / u()];
      await pose(130, { look: [0, 1], wide: 1.25, mouth: 0, rot: 0, left: [-0.36, -0.55], right: [0.36, -0.55] }, out);
      await sleep(170);
      await pose(110, { look: [0, 0], wide: 1.5, mouth: -1 }, out);
      await sleep(210);
      const depth = L.h - L.floor + u() * 1.3;
      const from = { l: A.left, r: A.right };
      await tween(620, (t) => {
        A.y = depth * t * t;
        A.sy = 1 + t * 0.14;
        A.sx = 1 - t * 0.1;
        const k = Math.min(1, t * 4);
        A.left = mixP(from.l, [-0.2, -1.12], k);
        A.right = mixP(from.r, [0.2, -1.12], k);
      }, true, (t) => t);
      A.on = false;
      S.heap++;
      tween(340, (t) => (S.heapHop = Math.sin(t * Math.PI)), true, (t) => t);
      await sleep(340);
      await tween(260, (t) => {
        S.door = 1 - t;
        S.lever = 1 - t;
      });
    },
    async enter() {
      Object.assign(A, { on: true, x: L.w + u() * 0.4, y: 0, rot: 0, sx: 1, sy: 1, wide: 1, mouth: 0.4, look: [-0.9, 0], left: [-0.3, -0.18], right: [0.3, -0.18], brush: 0, touch: null, grip: null });
      const from = A.x, steps = L.small ? 4 : 7;
      await tween(L.small ? 1000 : 1500, (t) => {
        A.x = mix(from, L.x, t);
        A.step = t * steps;
      }, true, (t) => t);
      A.step = 0;
      await sleep(220);
    },
    /** The next round: the wall is wiped, Ada's hands are empty, a fresh agent if the last one left. */
    async reset() {
      life++;
      slotSays.textContent = '';
      const tick = S.tick, lift = [...Ada.lift], joy = Ada.joy;
      const from = money.map((d) => palm(d.held ?? 1));
      money.forEach((d) => (d.held = null));
      Object.assign(A, { touch: null, grip: null, brush: 0, mouth: 0.4 });
      Ada.look = [1, -0.1];
      await tween(420, (t) => {
        S.tick = tick * (1 - t);
        Ada.lift = lift.map((v) => v * (1 - t));
        Ada.joy = joy * (1 - t);
        money.forEach((d, i) => {
          d.at = [from[i][0] - t * L.w * 0.35, from[i][1] - Math.sin(t * 3) * 30];
          d.spin = t * 6;
        });
      });
      S.tick = 0;
      money.forEach((d) => d.g.remove());
      money = [];
      paidCount = 0;
    },
  };

  // The lever can be dragged as well as pressed; the agent and its door can be pressed too.
  let y0 = 0, x0 = 0, down = false;
  const fire = () => {
    if (!lever.disabled) pulled();
  };
  lever.addEventListener('pointerdown', (e) => {
    down = true;
    [x0, y0] = [e.clientX, e.clientY];
    lever.setPointerCapture(e.pointerId);
  });
  lever.addEventListener('pointermove', (e) => {
    if (!down || lever.disabled) return;
    const pull = Math.min(1, Math.hypot(e.clientX - x0, e.clientY - y0) / 46);
    S.lever = pull * 0.9;
    wake();
    if (pull === 1) {
      down = false;
      fire();
    }
  });
  lever.addEventListener('pointercancel', () => {
    down = false;
    if (!lever.disabled) S.lever = 0;
  });
  lever.addEventListener('click', () => {
    down = false;
    fire();
  });
  press.addEventListener('click', fire);

  new ResizeObserver(measure).observe(root);
  document.fonts.ready.then(measure);
  measure();
  wake();
  return scene;
}
