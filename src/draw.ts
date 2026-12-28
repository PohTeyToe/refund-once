// Small tools for drawing in SVG.
export type P = [number, number];
export const C = { pink: '#ffb4cd', red: '#c3122f', blue: '#1b3bff', yellow: '#ffd21f', ink: '#26060f', cream: '#fff3ea', green: '#0b6148' };

const motion = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => motion.matches;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mixP = (a: P, b: P, t: number): P => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
export const linear = (t: number) => t;
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const out = (t: number) => 1 - (1 - t) ** 3;
export const over = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

type Attrs = Record<string, string | number>;
export function set(e: Element, attrs: Attrs) {
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
}
export function el(parent: Element, tag: string, attrs: Attrs = {}) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  set(e, attrs);
  parent.append(e);
  return e;
}
export function word(parent: Element, text: string, fill: string) {
  const e = el(parent, 'text', { 'text-anchor': 'middle', fill, 'font-family': 'Dela' });
  e.textContent = text;
  return e;
}

/** A number with weight: it is pulled to its target, overshoots and settles. */
export class Spring {
  v = 0;
  target: number;
  constructor(public x: number, public k = 260, public c = 18) {
    this.target = x;
  }
  /** Moves on by dt seconds. True while there is still movement to see. */
  step(dt: number, small = 0.002) {
    if (reduced()) this.snap(this.target);
    else {
      this.v += ((this.target - this.x) * this.k - this.v * this.c) * dt;
      this.x += this.v * dt;
      if (Math.abs(this.target - this.x) < small && Math.abs(this.v) < small * 12) this.snap(this.target);
    }
    return this.x !== this.target || this.v !== 0;
  }
  snap(x: number) {
    this.x = this.target = x;
    this.v = 0;
  }
}

/** An arm of fixed length: a slack curve that straightens as the hand gets far away. */
export function limb(a: P, b: P, len: number, side: number) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const d = Math.hypot(dx, dy) || 1;
  const sag = (Math.sqrt(Math.max(0, len * len - d * d)) / 2) * 1.15 * side;
  return `M${a[0]} ${a[1]}Q${(a[0] + b[0]) / 2 - (dy / d) * sag} ${(a[1] + b[1]) / 2 + (dx / d) * sag} ${b[0]} ${b[1]}`;
}

/** Keys hang from the top of their bow and are one unit long. A key from the order has Ada's own head. */
const BOWS = [
  'M0 0A.19 .19 0 1 1 0 .38 .19 .19 0 1 1 0 0Z',
  'M0 0L.21 .38H-.21Z',
  'M-.17 .02H.17V.36H-.17Z',
  'M0 0L.06 .13 .2 .14 .1 .24 .13 .38 0 .31-.13 .38-.1 .24-.2 .14-.06 .13Z',
  'M0 0L.2 .19 0 .38-.2 .19Z',
];
export type KeyShape = number | 'ada';
export function drawKey(parent: Element, shape: KeyShape) {
  const g = el(parent, 'g');
  const fill = shape === 'ada' ? C.red : C.blue;
  el(g, 'path', { fill, d: 'M-.05 .3H.05V1H-.05ZM.04 .62H.2V.72H.04ZM.04 .84H.24V.94H.04Z' });
  if (shape === 'ada') {
    el(g, 'path', { fill, d: 'M-.17 .46V.24A.17 .17 0 0 1 .17 .24V.46Z' });
    el(g, 'path', { fill: C.ink, d: 'M-.18 .27A.18 .19 0 0 1 .18 .27Q.1 .15 0 .17-.12 .18-.18 .27ZM0 -.03A.06 .06 0 1 1 0 .09 .06 .06 0 1 1 0 -.03Z' });
    el(g, 'circle', { fill: C.cream, cx: -0.065, cy: 0.31, r: 0.032 });
    el(g, 'circle', { fill: C.cream, cx: 0.065, cy: 0.31, r: 0.032 });
  } else {
    el(g, 'path', { fill, d: BOWS[shape % BOWS.length] });
    el(g, 'circle', { fill: C.pink, cx: 0, cy: shape === 1 ? 0.24 : 0.19, r: 0.065 });
  }
  return g;
}
