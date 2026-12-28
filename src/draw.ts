// Small tools for drawing in SVG.
export type P = [number, number];
export const C = { pink: '#ffb4cd', red: '#c3122f', blue: '#1b3bff', yellow: '#ffd21f', ink: '#26060f', cream: '#fff3ea' };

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

/** A numbered tag, one unit wide, hanging from the middle of its top. */
export function drawTag(parent: Element, text: string, fill: string) {
  const g = el(parent, 'g');
  el(g, 'path', { fill, d: 'M-.44 0H.44Q.5 0 .5 .06V.4Q.5 .46 .44 .46H-.44Q-.5 .46-.5 .4V.06Q-.5 0-.44 0Z' });
  el(g, 'circle', { fill: C.pink, cy: 0.075, r: 0.035 });
  set(word(g, text, C.cream), text.length > 5 ? { y: 0.325, 'font-size': 0.168 } : { y: 0.345, 'font-size': 0.215 });
  return g;
}
