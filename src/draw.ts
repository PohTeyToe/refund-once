// All drawing: flat shapes on a 2D canvas, no pictures. Nothing in here decides anything; it shows how a counter stands.
import { type Cat, catGeom, clamp, type Counter, type Layout, NOTE, type Robot } from './counter.ts';
import type { Guest } from './film.ts';

export const PAL = {
  lit: {
    note: '#1f7d4f', notes: '#2f9964',
    note2: '#bfe6c4',
    counter: '#f3a892',
    counter2: '#e8937b',
    toy: '#b7a3cf',
    toy2: '#9a84b8',
    mus: '#d9d3e4',
    wall: '#8cc4b9',
    wall2: '#7db6ab',
    beam: '#a3d3c8',
    floor: '#c94832',
    shade: '#983426',
    white: '#f6f8f3',
    grey: '#c3cfcb',
    steel: '#8b9c9c',
    ink: '#1b1830',
    cat: '#1b1830',
    blue: '#274a9c',
    yellow: '#ffd338',
    sky: '#1c2f5c',
    moon: '#f6f0cf',
    eye: '#f4ef9f',
    pink: '#ef8b93',
  },
  dark: {
    note: '#1b5a55', notes: '#256d66',
    note2: '#7faeb0',
    counter: '#8a5a78',
    counter2: '#774a69',
    toy: '#77709f',
    toy2: '#625b8b',
    mus: '#9fa3c4',
    wall: '#2f5b77',
    wall2: '#294f6a',
    beam: '#6d9db1',
    floor: '#67304c',
    shade: '#451d36',
    white: '#9db7c9',
    grey: '#6f8ea3',
    steel: '#4e6b82',
    ink: '#141126',
    cat: '#141126',
    blue: '#1d3268',
    yellow: '#d9ac2c',
    sky: '#1c2f5c',
    moon: '#f6f0cf',
    eye: '#fbf7b4',
    pink: '#9b5a7a',
  },
};
const TAU = Math.PI * 2,
  lerp = (a: number, b: number, t: number) => a + (b - a) * t;
type Palette = Record<keyof typeof PAL.lit, string>;
type Ctx = CanvasRenderingContext2D;
let g: Ctx, P: Palette;
export const use = (ctx: Ctx, lit: boolean) => {
  g = ctx;
  P = lit ? PAL.lit : PAL.dark;
};
const fill = (c: string) => {
  g.fillStyle = c;
  g.fill();
};
const line = (c: string, w: number) => {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.stroke();
};
const ell = (x: number, y: number, rx: number, ry: number, c: string, rot = 0) => {
  g.beginPath();
  g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
  fill(c);
};
const rr = (x: number, y: number, w: number, h: number, r: number | number[], c: string) => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  fill(c);
};
const poly = (pts: [number, number][], c: string) => {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
  g.closePath();
  fill(c);
};

function moonDisc(x: number, y: number, r: number, phase: number, c: string, bg: string) {
  // phase 1..7, sliver to full
  ell(x, y, r, r, c);
  const k = phase / 7;
  if (k < 1) {
    g.save();
    g.beginPath();
    g.arc(x, y, r + 0.6, 0, TAU);
    g.clip();
    ell(x - r * 2.05 * k, y, r * 1.06, r * 1.06, bg);
    g.restore();
  }
}
export function room(L: Layout, X0: number, Y0: number, X1: number, Y1: number) {
  // what never moves
  g.fillStyle = P.wall;
  g.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
  const w = L.win,
    wy = L.wallY;
  if (w) {
    const wb = w.y + w.h + 20;
    poly(
      [
        [w.x - 8, wb],
        [w.x + w.w + 8, wb],
        [w.x + w.w * 1.42, wy],
        [w.x + w.w * 0.12, wy],
      ],
      P.beam,
    );
  }
  g.fillStyle = P.floor;
  g.fillRect(X0, wy, X1 - X0, Y1 - wy);
  g.fillStyle = P.wall2;
  g.fillRect(X0, wy - 20, X1 - X0, 20);
  if (w) {
    rr(w.x - 16, w.y - 16, w.w + 32, w.h + 32, 12, P.white);
    rr(w.x - 34, w.y + w.h + 10, w.w + 68, 18, 6, P.white);
    g.fillStyle = P.sky;
    g.fillRect(w.x, w.y, w.w, w.h);
    moonDisc(w.x + w.w * 0.75, w.y + w.h * 0.34, w.w * 0.17, 3, P.moon, P.sky);
    g.fillStyle = P.white;
    g.fillRect(w.x + w.w / 2 - 5, w.y, 10, w.h);
    g.fillRect(w.x, w.y + w.h * 0.68, w.w, 9);
  }
  const k = L.socket,
    h = L.box;
  rr(X0 - 20, k.y - h / 2, k.x - X0 + 20, h, [0, 16, 16, 0], P.white);
  rr(k.x - 30, k.y - 38, 30, 76, [9, 0, 0, 9], P.grey);
  g.fillStyle = P.ink;
  g.fillRect(k.x - 15, k.y - 24, 15, 12);
  g.fillRect(k.x - 15, k.y + 12, 15, 12);
}
const text = (t: string, x: number, y: number, size: number, c: string, al: CanvasTextAlign = 'center') => {
  g.font = `600 ${size}px Jost,Futura,sans-serif`;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.fillStyle = c;
  g.fillText(t, x, y);
};
export function counter(L: Layout, X1: number) {
  const c = L.counter;
  ell(c.x + 30, c.bottom, 60, 10, P.shade);
  g.fillStyle = P.counter;
  g.fillRect(c.x, c.y, X1 - c.x + 4, c.bottom - c.y);
  g.fillStyle = P.counter2;
  g.fillRect(c.x, c.y + 20, X1 - c.x + 4, 10);
  rr(c.x - 22, c.y, X1 - c.x + 60, 22, 8, P.white);
}
/* the robot's own note: one line per order */
export function list(L: Layout, s: Counter) {
  const b = L.list,
    k = b.s;
  g.save();
  g.translate(b.x, b.y);
  g.scale(k, k);
  rr(-122, -84, 244, 176, 8, P.white);
  rr(-34, -98, 68, 26, 8, P.steel);
  g.save();
  g.beginPath();
  g.rect(-122, -66, 244, 152);
  g.clip();
  const up = (1 - s.roll) * 66;
  [
    [`${s.order - 1}`, 1] as const,
    [`${s.order}`, s.scribble] as const,
  ].forEach(([n, w], i) => {
    const y = -28 + i * 66 + up;
    text(n, -98, y, 41, P.ink, 'left');
    if (w > 0) {
      g.save();
      g.beginPath();
      g.rect(4, y - 34, 112 * w, 66);
      g.clip();
      g.translate(52, y);
      g.rotate(-0.06);
      text('paid', 0, 0, 43, P.blue);
      g.restore();
    } else {
      g.beginPath();
      g.moveTo(10, y + 17);
      g.lineTo(98, y + 17);
      g.lineCap = 'round';
      line(P.grey, 5);
    }
  });
  g.restore();
  g.restore();
}
/* the till remembers what it paid out, power cut or not */
export function till(L: Layout, s: Counter) {
  const c = L.till,
    k = c.s,
    o = s.drawer.v;
  g.save();
  g.translate(c.x, L.counter.y);
  g.scale(k, k);
  rr(-66 - o * 26, -34, 132, 28, 5, P.grey);
  rr(-70 - o * 30, -36, 14, 32, 4, P.steel);
  g.beginPath();
  g.moveTo(-74, 0);
  g.lineTo(-66, -86);
  g.lineTo(66, -86);
  g.lineTo(74, 0);
  g.closePath();
  fill(P.blue);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) rr(-44 + i * 32, -74 + j * 20, 24, 13, 4, P.white);
  rr(-60 - o * 22, -32, 112, 26, 5, P.sky);
  rr(-14 - o * 22, -22, 24, 7, 3, P.white);
  g.fillStyle = P.steel;
  g.fillRect(-8, -104, 16, 20);
  g.restore();
}
/* its sign faces the customer until somebody turns it round: whoever stands on the other side sees only the back */
export function sign(L: Layout, s: Counter) {
  const c = L.till,
    k = c.s,
    U = PAL.lit,
    t = s.shows,
    bad = /twice|again/.test(t),
    ok = /Already/.test(t),
    z = 1 + s.ping.v * 0.12;
  const turn = lerp(-0.66, 0.66, s.turn.v),
    depth = Math.sin(turn),
    face = Math.cos(turn);
  g.save();
  g.translate(c.x, L.counter.y - 137 * k);
  g.scale(k * z, k * z);
  // the casing, on the side of whoever can't read it
  const e = depth < 0 ? 1 : -1,
    bx = e * 112 * face,
    bw = e * 54 * Math.abs(depth),
    lean = 0.16 * depth * 112 * face * e;
  poly(
    [
      [bx - e * 2, -36 + lean],
      [bx + bw, -28 + lean],
      [bx + bw, 26 + lean],
      [bx - e * 2, 36 + lean],
    ],
    P.steel,
  );
  if (Math.abs(depth) > 0.3)
    for (const y of [-12, 0, 12]) {
      g.beginPath();
      g.moveTo(bx + bw * 0.3, y + lean);
      g.lineTo(bx + bw * 0.75, y + lean);
      g.lineCap = 'round';
      line(P.ink, 3.5);
    }
  g.transform(face, 0.16 * depth * face, 0, 1, 0, 0);
  rr(-112, -36, 224, 72, 12, bad ? U.floor : ok ? U.white : U.sky);
  if (t) text(t, 0, 2, t.length > 11 ? 37 : 40, ok ? U.ink : U.white);
  g.restore();
}
export function note(x: number, y: number, rot: number, s = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(s, s);
  rr(-62, -31, 124, 62, 6, P.note);
  g.beginPath();
  g.roundRect(-54, -23, 108, 46, 3);
  line(P.note2, 3);
  ell(0, 0, 17, 17, P.note2);
  text('$', 0, 1, 27, P.note);
  g.restore();
}
export function pile(x: number, L: Layout, n: number) {
  if (n < 0.1) return;
  ell(x, L.floor + 6, 112, 10, P.shade);
  for (let i = 0; i < n; i++) {
    const j = ((i * 53 + 17) % 29) - 14,
      y = L.floor - i * NOTE - NOTE;
    g.save();
    g.translate(x + j, y + 13);
    g.rotate((((i * 37) % 9) - 4) * 0.007);
    rr(-104, -13, 208, 25, 5, P.note);
    g.fillStyle = P.note2;
    g.fillRect(-96, 4, 192, 3);
    ell(0, -3, 24, 5.5, P.note2);
    g.restore();
  }
}
/* what it brings back: a wind-up mouse, thoroughly chewed */
export function toy(x: number, y: number, rot: number, n: number, s = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  s *= 1.2;
  g.scale(s, s);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(44, -8);
  g.bezierCurveTo(74, -2, 60, -30, 84, -24);
  g.lineTo(90, -34);
  line(P.toy2, 6);
  ell(38, -52, 13, 9, P.steel, 0.7);
  ell(52, -60, 11, 8, P.steel, -0.5);
  g.beginPath();
  g.moveTo(24, -34);
  g.lineTo(42, -54);
  line(P.steel, 6);
  // body with bites out of it
  g.beginPath();
  g.moveTo(-56, -8);
  g.quadraticCurveTo(-48, -44, -8, -48);
  g.quadraticCurveTo(10, -50, 16, -44);
  g.quadraticCurveTo(12, -32, 24, -34);
  g.quadraticCurveTo(28, -26, 38, -32);
  g.quadraticCurveTo(50, -22, 48, -2);
  g.quadraticCurveTo(20, 2, -20, 1);
  g.quadraticCurveTo(-60, 2, -56, -8);
  g.closePath();
  fill(P.toy);
  for (const [a, b, r] of [
    [20, -39, 9],
    [30, -34, 7],
    [14, -44, 6],
  ])
    ell(a, b, r, r * 0.8, P.white);
  const dmg = n % 2;
  if (dmg > 0) {
    for (const [a, b, r] of [
      [-2, -2, 8],
      [8, 0, 7],
      [-10, 0, 6],
    ])
      ell(a, b, r, r * 0.8, P.white);
  }
  ell(-20, -46, 15, 17, P.toy2, -0.3);
  ell(-20, -45, 8, 10, P.pink, -0.3);
  if (dmg < 1) {
    ell(-2, -52, 14, 16, P.toy2, 0.3);
  } else {
    poly(
      [
        [-10, -46],
        [-8, -64],
        [-1, -56],
        [4, -64],
        [8, -44],
      ],
      P.toy2,
    );
  }
  g.beginPath();
  g.moveTo(-41, -30);
  g.lineTo(-31, -20);
  g.moveTo(-31, -30);
  g.lineTo(-41, -20);
  line(P.ink, 4.5);
  ell(-58, -9, 6, 5, P.pink);
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    g.moveTo(-14 + i * 9, -24 + (i % 2) * 2);
    g.lineTo(-12 + i * 9, -14 + (i % 2) * 2);
  }
  g.moveTo(-18, -19);
  g.lineTo(18, -18);
  line(P.ink, 3);
  if (!n) return g.restore();
  // order tag
  g.beginPath();
  g.moveTo(-6, -6);
  g.lineTo(-20, 20);
  line(P.ink, 3);
  g.save();
  g.translate(-22, 36);
  g.rotate(-rot * 0.8 - 0.06);
  rr(-41, -19, 82, 39, 6, P.white);
  text(`${n}`, 0, 2, 33, P.ink);
  g.restore();
  g.restore();
}
/* the next in line, a real one */
export function mouse(m: Guest, L: Layout) {
  const s = L.guest;
  g.save();
  g.translate(m.x.v, m.y.v - m.hop.v);
  g.rotate(m.rot.v);
  g.scale(s, s);
  g.lineCap = 'round';
  const e = m.fear.v;
  if (m.pile)
    for (let i = 0; i < m.pile; i++) {
      rr(-52, -14, 104, 15, 4, P.note);
      ell(0, -7, 13, 4, P.note2);
    }
  if (m.pile) g.translate(0, -14);
  g.beginPath();
  g.moveTo(-18, -8);
  g.bezierCurveTo(-60, 4, -44, -40, -66, -38);
  line(P.pink, 5);
  g.beginPath();
  g.moveTo(-30, 0);
  g.bezierCurveTo(-44, -50, -22, -92, 0, -92);
  g.bezierCurveTo(22, -92, 44, -50, 30, 0);
  g.closePath();
  fill(P.mus);
  ell(-14, 0, 13, 6, P.pink);
  ell(14, 0, 13, 6, P.pink);
  for (const k of [-1, 1]) {
    ell(k * 27, -108 - e * 6, 22, 23 + e * 4, P.mus);
    ell(k * 27, -107 - e * 6, 13, 14 + e * 3, P.pink);
  }
  ell(0, -84, 30, 27, P.mus);
  const lx = m.lx.v;
  for (const k of [-1, 1]) {
    const r = 4.8 + e * 5;
    if (e > 0.25) ell(k * 12 + lx * 6, -90, r + 3.5, r + 5, P.white);
    ell(k * 12 + lx * (6 + e * 3), -90, Math.min(r, 5.5), Math.min(r, 5.5) * 1.15, P.ink);
  }
  ell(lx * 9, -76, 5, 4, P.pink);
  if (e > 0.4) ell(lx * 7, -65, 5, 6 * e, P.ink);
  else {
    g.beginPath();
    g.moveTo(lx * 7 - 6, -68);
    g.quadraticCurveTo(lx * 7, -68 + m.smile.v * 7, lx * 7 + 6, -68);
    line(P.ink, 3);
  }
  if (!m.pile) {
    rr(-20, -52, 40, 32, 4, P.white);
    g.fillStyle = P.blue;
    g.fillRect(-3, -52, 6, 32);
    ell(-20, -36, 6, 6, P.pink);
    ell(20, -36, 6, 6, P.pink);
  } else {
    g.beginPath();
    g.moveTo(-18, -50);
    g.lineTo(-26, -30);
    g.moveTo(18, -50);
    g.lineTo(26, -30);
    line(P.mus, 9);
  }
  g.restore();
}
export function cord({ plug: p, L, t }: Counter) {
  const slack = p.slack,
    f = L.floor + 13,
    k = L.plug,
    c = Math.cos(p.a),
    s = Math.sin(p.a),
    ax = p.x + c * 62 * k,
    ay = p.y + s * 62 * k,
    w = slack * 14 * Math.sin(t * 34);
  g.beginPath();
  g.moveTo(ax, ay);
  g.bezierCurveTo(ax + c * 46, ay + s * 46 + w, ax + 4, f + w, Math.max(ax + 66, L.socket.x + 150), f);
  g.lineTo(L.counter.x + 8, f);
  g.lineCap = 'round';
  line(P.yellow, 14);
}
export function plug({ plug: p, L }: Counter, hot: boolean) {
  const k = L.plug * (hot ? 1.1 : 1);
  g.save();
  g.translate(p.x, p.y);
  g.rotate(p.a);
  g.scale(k, k);
  if (!p.in) {
    g.fillStyle = P.steel;
    g.fillRect(-20, -17, 22, 9);
    g.fillRect(-20, 8, 22, 9);
  }
  rr(0, -31, 40, 62, [6, 20, 20, 6], P.yellow);
  rr(34, -13, 30, 26, 8, P.yellow);
  g.fillStyle = P.ink;
  g.fillRect(12, -14, 5, 28);
  g.fillRect(22, -14, 5, 28);
  g.restore();
}

/* ---------- the cat ---------- */
/** The seven in the row, each somebody. The first is the one from the counter. */
const CATS: { coat?: string; mark?: 'stripes' | 'tuxedo' | 'mask' | 'pale'; collar?: string }[] = [
  {},
  { coat: '#e79a4b', mark: 'stripes' },
  { coat: '#f6f0cf', mark: 'pale', collar: '#c94832' },
  { coat: '#6d7f86', collar: '#ffd338' },
  { coat: '#1b1830', mark: 'tuxedo', collar: '#ef8b93' },
  { coat: '#d8c3a5', mark: 'mask' },
  { coat: '#7a4a3a', mark: 'stripes', collar: '#8cc4b9' },
];
/** The same colour with the light off. */
const mix = (c: string) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(c.slice(i, i + 2), 16) * 0.45 + [20, 40, 62][(i - 1) / 2]).toString(16).padStart(2, '0')).join('');
let F: { coat: string; line: string };
export function cat(C: Cat, floor: number, power: boolean, who = 0) {
  const { coat, mark, collar } = CATS[who];
  F = coat ? { coat: power ? coat : mix(coat), line: mark === 'pale' ? P.ink : P.white } : { coat: P.cat, line: P.white };
  const G = catGeom(C, floor),
    { W, H, fl } = G;
  if (C.lift.v < 20) ell(C.x, floor + 6, W * 0.5 + 18, 11, P.shade);
  // tail
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const tx = C.x - W * 0.3,
    tw = C.tail.v;
  g.beginPath();
  g.moveTo(tx + 20, fl - 16);
  // At rest it curls up behind the cat. Up to something, it goes where its tip is.
  const to = C.reach.v,
    [qx, qy] = [C.tipX.v, C.tipY.v];
  g.bezierCurveTo(
    lerp(tx - 70 - W * 0.1, tx - 50, to),
    lerp(fl - 6, fl + 4, to),
    lerp(tx - 80 - W * 0.12 + tw * 20, qx + 60, to),
    lerp(fl - 70 - tw * 10, qy + 14, to),
    lerp(tx - 52 - W * 0.12 + tw * 34, qx - 8, to),
    lerp(fl - 112 - Math.abs(tw) * 14, qy, to),
  );
  line(F.coat, 21);
  // body, rolling on its base
  g.save();
  g.translate(G.px, fl);
  g.rotate(C.roll.v);
  const tw2 = 40;
  g.beginPath();
  g.moveTo(-W * 0.26, 0);
  g.bezierCurveTo(-W * 0.6, 0, -W * 0.56, -H * 0.42, -tw2, -H * 0.9);
  const ex = W * 0.56 - tw2,
    ey = H * (0.9 - 0.42),
    en = (H * 0.17) / Math.hypot(ex, ey);
  g.bezierCurveTo(-tw2 + ex * en, -H * 0.9 - ey * en, tw2 - ex * en, -H * 0.9 - ey * en, tw2, -H * 0.9);
  g.bezierCurveTo(W * 0.56, -H * 0.42, W * 0.6, 0, W * 0.26, 0);
  g.closePath();
  fill(F.coat);
  g.restore();
  // neck joins head to shoulders wherever the head goes
  const hx = C.hx.v,
    hy = C.hy.v,
    sh: [number, number] = [lerp(G.top[0], G.px, 0.3), lerp(G.top[1], fl, 0.22)];
  g.beginPath();
  g.moveTo(...sh);
  g.quadraticCurveTo(G.top[0], G.top[1] + 4, hx, hy + 14);
  line(F.coat, 78);
  // paws
  const paw = (p: Cat['pL'], side: number) => {
    const sx = G.px + side * W * 0.24 + Math.sin(C.roll.v) * H * 0.5,
      sy = fl - H * 0.5;
    if (p.out) {
      g.beginPath();
      g.moveTo(sx, sy);
      g.quadraticCurveTo(lerp(sx, p.x.v, 0.5), Math.min(sy, p.y.v) + 10, p.x.v, p.y.v);
      line(F.coat, 32);
    }
    ell(p.x.v, p.y.v, 20, p.out ? 18 : 12, mark === 'pale' ? P.grey : P.white);
  };
  paw(C.pR, 1);
  paw(C.pL, -1);
  if (collar) {
    g.save();
    g.translate(hx, hy + 52);
    g.beginPath();
    g.moveTo(-38, -4);
    g.quadraticCurveTo(0, 14, 38, -4);
    g.lineCap = 'round';
    line(power ? collar : mix(collar), 11);
    g.restore();
  }
  head(C, hx, hy, power, mark);
}
function head(C: Cat, x: number, y: number, power: boolean, mark = '') {
  const lx = C.lx.v,
    ly = C.ly.v,
    ck = C.cheek.v,
    e = C.ear.v;
  g.save();
  g.translate(x, y);
  g.rotate(C.tilt.v);
  for (const s of [-1, 1]) {
    g.save();
    g.scale(s, 1);
    g.translate(38 - lx * s * 6, -30 + ly * 3);
    g.rotate(e * 0.95 + (s * lx > 0 ? 0.06 : 0));
    g.beginPath();
    g.moveTo(-28, -2);
    g.quadraticCurveTo(-8, -44, 14, -60);
    g.quadraticCurveTo(28, -28, 27, 14);
    g.closePath();
    fill(F.coat);
    g.beginPath();
    g.moveTo(-9, -14);
    g.quadraticCurveTo(2, -36, 11, -43);
    g.quadraticCurveTo(17, -24, 17, -8);
    g.closePath();
    fill(P.pink);
    g.restore();
  }
  ell(0, 0, 70, 54, F.coat);
  ell(-44 - ck * 8, 16, 30 + ck * 13, 27 + ck * 8, F.coat);
  ell(44 + ck * 8, 16, 30 + ck * 13, 27 + ck * 8, F.coat);
  const fx = lx * 21,
    fy = ly * 13;
  if (mark === 'stripes')
    for (const q of [-1, 0, 1]) {
      g.beginPath();
      g.moveTo(q * 15, -50 + Math.abs(q) * 4);
      g.lineTo(q * 12, -33);
      g.lineCap = 'round';
      line(P.shade, 7);
    }
  if (mark === 'tuxedo') {
    ell(0, 24, 34, 25, P.white);
    poly(
      [
        [-11, 14],
        [0, -40],
        [11, 14],
      ],
      P.white,
    );
  }
  if (mark === 'mask') ell(0, 14, 44, 34, P.ink);
  // whiskers
  g.beginPath();
  for (const s of [-1, 1])
    for (const k of [-1, 0, 1]) {
      const ax = fx + s * (44 - lx * s * 6),
        ay = 20 + fy + k * 6;
      g.moveTo(ax, ay);
      g.lineTo(ax + s * (42 - lx * s * -8), ay + k * 9 - 2);
    }
  line(F.line, 2.4);
  for (const s of [-1, 1]) {
    const away = clamp(-s * lx),
      ex = fx + s * (28 - away * 5),
      ey = -6 + fy,
      rx = 20 * (1 - away * 0.3) * (1 + C.wide.v * 0.16),
      ry = 22 * (1 + C.wide.v * 0.2);
    ell(ex, ey, rx, ry, P.eye);
    const pu = C.pupil.v,
      pr = lerp(4.5, 14.5, power ? pu : Math.max(0.8, pu));
    ell(ex + lx * 5, ey + ly * 6, Math.min(pr, rx - 2), lerp(16, 16.5, pu), P.ink);
    if (C.sly.v < 0.4) ell(ex + lx * 5 - 4, ey + ly * 6 - 7 + C.lid.v * 14, 3.6, 3.6, P.white);
    const lid = clamp(C.lid.v);
    if (lid > 0.02) {
      g.save();
      g.beginPath();
      g.ellipse(ex, ey, rx + 1.5, ry + 1.5, 0, 0, TAU);
      g.clip();
      g.translate(ex, ey);
      g.rotate(-s * C.sly.v * 0.3);
      g.fillStyle = F.coat;
      g.fillRect(-rx - 5, -ry - 10, rx * 2 + 10, 10 + ry * 2 * lid);
      g.restore();
    }
    if (C.low.v > 0.02) {
      g.save();
      g.beginPath();
      g.ellipse(ex, ey, rx + 1.5, ry + 1.5, 0, 0, TAU);
      g.clip();
      g.beginPath();
      g.ellipse(ex, ey + ry * 1.75 - C.low.v * ry * 0.9, rx * 1.5, ry, 0, 0, TAU);
      fill(F.coat);
      g.restore();
    }
    if (lid > 0.93 || C.low.v > 0.95) {
      g.beginPath();
      const u = C.low.v > 0.5 ? -1 : 1;
      g.moveTo(ex - 13, ey + 2);
      g.quadraticCurveTo(ex, ey + 2 + u * 11, ex + 13, ey + 2);
      line(P.eye, 4);
    }
  }
  const nx = fx * 1.35,
    ny = 17 + fy * 1.2,
    mo = C.mouth.v;
  if (mo > 0.05) ell(nx, ny + 13 + mo * 7, 9 + mo * 8, 4 + mo * 14, '#c8394a');
  g.beginPath();
  g.moveTo(nx - 8, ny - 4);
  g.lineTo(nx + 8, ny - 4);
  g.lineTo(nx, ny + 5);
  g.closePath();
  fill(P.pink);
  const sm = C.smile.v;
  g.beginPath();
  g.moveTo(nx - 15 - sm * 5, ny + 9 - sm * 4);
  g.quadraticCurveTo(nx - 7, ny + 17, nx, ny + 8);
  g.quadraticCurveTo(nx + 7, ny + 17, nx + 15 + sm * 5, ny + 9 - sm * 4);
  line(mark === 'mask' ? P.white : mark === 'tuxedo' ? P.ink : F.line, 3);
  g.restore();
}

/* ---------- the robot ---------- */
function hose(x0: number, y0: number, x1: number, y1: number, sag: number) {
  const up = clamp((y0 - y1 - 70) / 150) * (sag > 0 ? 1 : 0);
  const mx = lerp((x0 + x1) / 2 + sag, Math.max(x0 + 44, x1 + 10), up),
    my = lerp(Math.max(y0, y1) * 0.35 + Math.min(y0, y1) * 0.65 + 44, y0 - (y0 - y1) * 0.25, up);
  g.beginPath();
  g.moveTo(x0, y0);
  g.quadraticCurveTo(mx, my, x1, y1);
  g.lineCap = 'round';
  line(P.steel, 22);
  g.setLineDash([5, 8]);
  g.lineCap = 'butt';
  line(P.grey, 22);
  g.setLineDash([]);
  return Math.atan2(y1 - my, x1 - mx);
}
function claw(x: number, y: number, a: number, grip: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  rr(-10, -13, 20, 26, 6, P.steel);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(6, s * 8);
    g.lineTo(18, s * (19 - grip * 4));
    g.lineTo(34, s * (13 - grip * 7));
    line(P.steel, 8);
  }
  g.restore();
}
export function robotBack(R: Robot, L: Layout, pencil = true) {
  // the writing arm, behind the body
  const x = L.robot + R.lean.v * 0.3,
    f = L.stand;
  const a = hose(x + 72, f - 176 + R.drop.v * 0.2, R.rx.v, R.ry.v, 30);
  if (pencil) {
  g.save();
  g.translate(R.rx.v + Math.cos(a) * 30, R.ry.v + Math.sin(a) * 30);
  g.rotate(0.62);
  g.fillStyle = P.blue;
  g.fillRect(-26, -8, 64, 16);
  poly(
    [
      [-26, -8],
      [-44, 0],
      [-26, 8],
    ],
    P.white,
  );
  poly(
    [
      [-37, -3],
      [-44, 0],
      [-37, 3],
    ],
    P.ink,
  );
  rr(34, -8, 13, 16, 4, P.pink);
  g.restore();
  }
  claw(R.rx.v, R.ry.v, a, 0.1);
}
export function robot(R: Robot, L: Layout, power: boolean) {
  const x = L.robot,
    f = L.stand,
    le = R.lean.v,
    st = R.sq.v;
  const by = f - 18,
    bh = 184 * (1 + st);
  g.save();
  g.translate(x, by);
  g.transform(1, 0, -le / 420, 1, 0, 0);
  g.beginPath();
  g.moveTo(-86, 0);
  g.lineTo(-74, -bh + 26);
  g.quadraticCurveTo(-72, -bh, -46, -bh);
  g.lineTo(46, -bh);
  g.quadraticCurveTo(72, -bh, 74, -bh + 26);
  g.lineTo(86, 0);
  g.closePath();
  fill(P.white);
  // apron
  g.beginPath();
  g.moveTo(-40, -bh + 30);
  g.lineTo(40, -bh + 30);
  g.lineTo(48, -bh * 0.55);
  g.lineTo(66, -bh * 0.52);
  g.lineTo(70, -14);
  g.quadraticCurveTo(0, 6, -70, -14);
  g.lineTo(-66, -bh * 0.52);
  g.lineTo(-48, -bh * 0.55);
  g.closePath();
  fill(P.blue);
  g.beginPath();
  g.moveTo(-40, -bh + 30);
  g.lineTo(-52, -bh + 2);
  g.moveTo(40, -bh + 30);
  g.lineTo(52, -bh + 2);
  line(P.blue, 7);
  g.beginPath();
  g.roundRect(-26, -bh * 0.42, 52, 34, [2, 2, 14, 14]);
  line(P.white, 4);
  g.restore();
  // neck and head
  const nx = x + le * 0.42,
    ny = by - bh,
    hx = nx + R.hx.v,
    hy = ny - 74 + R.hy.v;
  g.beginPath();
  g.moveTo(nx, ny + 4);
  g.quadraticCurveTo(nx, (ny + hy) / 2, hx, hy + 30);
  g.lineCap = 'butt';
  line(P.steel, 34);
  g.setLineDash([5, 6]);
  line(P.grey, 34);
  g.setLineDash([]);
  g.save();
  g.translate(hx, hy);
  g.rotate(R.tilt.v);
  const lx = R.lx.v,
    ly = R.ly.v;
  // bulb
  rr(-13, -76, 26, 20, 4, P.steel);
  ell(0, -90, 20, 22, power ? P.yellow : P.steel);
  if (power) ell(-6, -97, 5, 6, P.white);
  // ears: dials
  rr(-92, -20, 16, 40, 5, P.steel);
  rr(76, -20, 16, 40, 5, P.steel);
  g.beginPath();
  g.moveTo(-80, 44);
  g.lineTo(-74, -34);
  g.quadraticCurveTo(-70, -60, -44, -60);
  g.lineTo(44, -60);
  g.quadraticCurveTo(70, -60, 74, -34);
  g.lineTo(80, 44);
  g.quadraticCurveTo(78, 54, 66, 54);
  g.lineTo(-66, 54);
  g.quadraticCurveTo(-78, 54, -80, 44);
  g.closePath();
  fill(P.white);
  const fx = lx * 13,
    fy = ly * 8;
  for (const s of [-1, 1]) {
    const ex = fx + s * 34,
      ey = -10 + fy;
    ell(ex, ey, 31, 31, P.steel);
    ell(ex, ey, 25, 25, power ? P.white : P.ink);
    if (power) {
      ell(ex + lx * 11, ey + ly * 11, 11, 11, P.ink);
      ell(ex + lx * 11 - 4, ey + ly * 11 - 4, 3.4, 3.4, P.white);
    }
    const lid = clamp(R.lid.v);
    if (lid > 0.02) {
      g.save();
      g.beginPath();
      g.arc(ex, ey, 26.5, 0, TAU);
      g.clip();
      g.fillStyle = P.grey;
      g.translate(ex, ey);
      g.rotate(s * -R.brow.v * 0.3);
      g.fillRect(-34, -46, 68, 18 + lid * 56);
      g.fillStyle = P.steel;
      g.fillRect(-34, -32 + lid * 56, 68, 5);
      g.restore();
    }
    g.save();
    g.translate(ex, ey - 40 - R.up.v * 9);
    g.rotate(s * R.brow.v * 0.42);
    rr(-17, -4, 34, 8, 4, P.ink);
    g.restore();
  }
  // mouth: a small lever
  const m = R.smile.v;
  g.beginPath();
  g.moveTo(fx - 18, 33 + fy - m * 4);
  g.quadraticCurveTo(fx, 33 + fy + m * 11, fx + 18, 33 + fy - m * 4);
  g.lineCap = 'round';
  line(P.ink, 5);
  g.restore();
}
export function robotFront(R: Robot, L: Layout, order = 0) {
  const held = R.held,
    x = L.robot + R.lean.v * 0.3,
    a = hose(x - 72, L.stand - 176 + R.drop.v * 0.2, R.gx.v, R.gy.v, -26);
  if (held === 'note') note(R.gx.v + Math.cos(a) * 62, R.gy.v + Math.sin(a) * 40, R.rot.v, 1);
  if (held === 'toy') toy(R.gx.v - 4, R.gy.v + 52, R.rot.v, order);
  claw(R.gx.v, R.gy.v, a, held ? 0 : 0.5);
}

/* ---------- all together ---------- */
type Show = Counter & { guest?: Guest | null; swept?: { n: number; x: number } | null };
type Box = [left: number, top: number, right: number, bottom: number];
/** One piece of the picture: what it covers, what it depends on, and how it's painted. As long as nothing it depends
 *  on has changed there is no need to paint it again (stage.ts). */
export type Part = { name: string; box: (s: Show) => Box | null; needs: (s: Show) => unknown[]; paint: (s: Show, hot: boolean) => void };

/** Rounded to what can still be seen: a quarter of a unit for places, a thousandth for angles and faces. */
const place = (...v: number[]) => v.map((x) => Math.round(x * 4)),
  fine = (...v: number[]) => v.map((x) => Math.round(x * 500));
const around = (points: [number, number, number][]): Box => [
  Math.min(...points.map(([x, , r]) => x - r)),
  Math.min(...points.map(([, y, r]) => y - r)),
  Math.max(...points.map(([x, , r]) => x + r)),
  Math.max(...points.map(([, y, r]) => y + r)),
];
/** On a phone the idle hand rests behind the counter. */
const tucked = ({ R, L }: Show) => !R.held && R.gy.v > L.counter.y - 6 && L.tall;
const paws = ({ C }: Show) => [C.pL, C.pR];

/** From the back to the front. The counter itself belongs to the room. */
export const PARTS: Part[] = [
  {
    name: 'list',
    box: ({ L: { list: b } }) => [b.x - 126 * b.s, b.y - 102 * b.s, b.x + 126 * b.s, b.y + 96 * b.s],
    needs: (s) => [s.order, ...fine(s.scribble, s.roll)],
    paint: (s) => list(s.L, s),
  },
  {
    name: 'robot',
    box: (s) => {
      const { R, L } = s,
        x = L.robot,
        [l, t, r] = around([
          [x, L.stand - 200, 130],
          [x + R.lean.v * 0.42 + R.hx.v, L.stand - 276 + R.hy.v, 128],
          [R.rx.v, R.ry.v, 84],
          [x + 116, L.stand - 176, 20],
          ...(R.held === 'toy' || tucked(s) ? ([[R.gx.v, R.gy.v, 130]] as [number, number, number][]) : []),
        ]);
      return [l, t, r, L.counter.y];
    },
    needs: (s) => {
      const { R } = s,
        hand = R.held === 'toy' || tucked(s);
      return [...place(R.hx.v, R.hy.v, R.lean.v, R.drop.v, R.rx.v, R.ry.v), ...fine(R.tilt.v, R.lx.v, R.ly.v, R.lid.v, R.brow.v, R.up.v, R.smile.v, R.sq.v * 4), hand, ...(hand ? [R.held, s.order, ...place(R.gx.v, R.gy.v), ...fine(R.rot.v)] : [])];
    },
    paint: (s) => {
      const { R, L } = s;
      g.save();
      g.beginPath();
      g.rect(-2000, L.counter.y - 2000, 6000, 2000);
      g.clip();
      robotBack(R, L);
      robot(R, L, s.power);
      if (R.held === 'toy' || tucked(s)) robotFront(R, L, s.order);
      g.restore();
    },
  },
  {
    name: 'till',
    box: ({ L: { till: c, counter: b } }) => [c.x - 112 * c.s, b.y - 110 * c.s, c.x + 78 * c.s, b.y + 4],
    needs: (s) => fine(s.drawer.v),
    paint: (s) => till(s.L, s),
  },
  {
    name: 'pile',
    box: (s) => (s.pile || s.swept ? [s.C.x - 124 - (s.swept?.x ?? 0), s.L.floor - Math.max(s.pile, s.swept?.n ?? 0) * NOTE - 12, s.C.x + 124, s.L.floor + 18] : null),
    needs: (s) => [s.pile, s.swept?.n, ...place(s.C.x, s.swept?.x ?? 0)],
    paint: (s) => {
      if (s.swept) pile(s.C.x - s.swept.x, s.L, s.swept.n);
      pile(s.C.x, s.L, s.pile);
    },
  },
  {
    name: 'cat',
    box: ({ C, L }) => {
      const G = catGeom(C, L.floor);
      return around([
        [C.hx.v, C.hy.v, 124],
        [G.px, G.fl - 40, 96],
        [C.x - 130, G.fl - 80, 80],
        [C.pL.x.v, C.pL.y.v, 24],
        [C.pR.x.v, C.pR.y.v, 24],
        [C.x, L.floor + 6, 12],
        ...(C.reach.v > 0.01 ? ([[C.tipX.v, C.tipY.v, 40]] as [number, number, number][]) : []),
      ]);
    },
    needs: (s) => {
      const { C } = s;
      return [
        ...place(C.x, C.hx.v, C.hy.v, C.lift.v, C.hop.v, C.lean.v, C.tipX.v, C.tipY.v),
        Math.sign(C.lx.v), // the ears follow its eyes to one side or the other
        ...paws(s).flatMap((p) => [p.out, ...place(p.x.v, p.y.v)]),
        ...fine(C.sq.v, C.roll.v, C.tail.v, C.reach.v, C.lx.v, C.ly.v, C.tilt.v, C.cheek.v, C.ear.v, C.wide.v, C.pupil.v, C.lid.v, C.sly.v, C.low.v, C.mouth.v, C.smile.v),
      ];
    },
    paint: (s) => cat(s.C, s.L.floor, s.power),
  },
  {
    name: 'toy',
    box: ({ item: I, C }) => (I.at === 'mouth' ? around([[C.hx.v + 44 + C.lx.v * 20, C.hy.v + 44, 124]]) : I.at === 'counter' ? [I.x.v - 130, I.y.v - 116, I.x.v + 130, I.y.v + 82] : null),
    needs: ({ item: I, C, order }) => [I.at, order, ...(I.at === 'mouth' ? place(C.hx.v, C.hy.v, C.lx.v * 20) : [...place(I.x.v, I.y.v), ...fine(I.r.v)])],
    paint: ({ item: I, C, order }) => {
      if (I.at === 'mouth') toy(C.hx.v + 44 + C.lx.v * 20, C.hy.v + 44, -0.25, order, 0.8);
      if (I.at === 'counter') toy(I.x.v, I.y.v, I.r.v, order);
    },
  },
  {
    name: 'notes',
    box: (s) => (s.fly.length ? around(flying(s).map(([x, y]) => [x, y, 112])) : null),
    needs: (s) => flying(s).flatMap((f) => fine(...f)),
    paint: (s) => flying(s).forEach((f) => note(...f)),
  },
  {
    name: 'arm',
    box: (s) => {
      const { R, L } = s;
      if (R.held === 'toy' || tucked(s)) return null;
      const shoulder = L.robot + R.lean.v * 0.3 - 72;
      return around([
        [shoulder, L.stand - 176 + R.drop.v * 0.2, 16],
        [R.gx.v, R.gy.v, R.held ? 138 : 50],
        [(shoulder + R.gx.v) / 2 - 26, Math.max(L.stand - 176, R.gy.v) + 14, 24],
      ]);
    },
    needs: ({ R }) => [R.held, ...place(R.lean.v * 0.3, R.drop.v * 0.2, R.gx.v, R.gy.v), ...fine(R.rot.v)],
    paint: ({ R, L }) => robotFront(R, L),
  },
  {
    // In front of the money, so that nothing ever covers what the till says.
    name: 'sign',
    box: ({ L: { till: c, counter: b } }) => [c.x - 152 * c.s, b.y - 200 * c.s, c.x + 152 * c.s, b.y - 74 * c.s],
    needs: (s) => [s.shows, ...fine(s.ping.v, s.turn.v)],
    paint: (s) => sign(s.L, s),
  },
  {
    name: 'wire',
    box: ({ plug: p, L, guest: M }) => {
      const [l, t, r] = around([[p.x + 20, p.y, 110], ...(M ? ([[M.x.v, M.y.v - M.hop.v - 70, 110]] as [number, number, number][]) : [])]);
      // The cord runs along the floor to the counter, from wherever a hand has carried the plug.
      return [Math.min(l, L.counter.x), t, Math.max(r + 110, L.counter.x + 18), L.floor + 40];
    },
    needs: ({ plug: p, guest: M, t, C }) => [
      p.in,
      !C.walk,
      ...place(p.x, p.y, p.slack && p.slack * Math.sin(t * 34) * 14),
      ...fine(p.a),
      ...(M ? [M.pile, ...place(M.x.v, M.y.v, M.hop.v), ...fine(M.rot.v, M.fear.v, M.lx.v, M.smile.v)] : []),
    ],
    paint: (s, hot) => {
      cord(s);
      plug(s, hot);
      if (s.guest) mouse(s.guest, s.L);
    },
  },
];
/** Where the banknotes in the air are, how they lie and how big they look. */
const flying = (s: Show) =>
  s.fly.map(({ t: u, x, y, r, guest }): [number, number, number, number] => [
    x + ((guest ? s.L.next : s.C.x) - x) * u,
    y + (s.L.floor - (guest ? 0 : s.pile * NOTE) - 13 - y) * u * u - Math.sin(u * Math.PI) * 30,
    r * (1 - u) - u * 0.2,
    1 + u * 0.5,
  ]);
/** Paints the pieces asked for, from the back to the front. On its way in and out the cat passes in front of the plug. */
export function paint(s: Show, hot: boolean, wanted: (piece: number) => boolean, between = (_piece: number) => {}) {
  const wire = PARTS.length - 1,
    order = PARTS.map((_, i) => i);
  if (s.C.walk) order.splice(3, 0, order.pop()!);
  for (const i of order) {
    if (wanted(i)) PARTS[i].paint(s, hot && i === wire);
    between(i);
  }
}
/** Everything at once, the counter included. */
export const scene = (s: Show, right: number) =>
  paint(
    s,
    false,
    (i) => !!PARTS[i].box(s),
    (i) => i === 1 && counter(s.L, right),
  );
/* one of the seven, without a counter in front of it. Off: slumped, in the dark */
export function standing(R: Robot, L: Layout, cat: number, on: boolean) {
  ell(L.robot, L.stand + 4, 104, 12, P.shade);
  for (const k of [-52, 0, 52]) {
    ell(L.robot + k, L.stand - 9, 14, 14, P.ink);
    ell(L.robot + k, L.stand - 9, 5, 5, P.grey);
  }
  robotBack(R, L, false);
  robot(R, L, on);
  robotFront(R, L);
  ell(cat, L.floor + 6, 96, 10, P.shade);
}
/* nobody can be asked here: the shutter is down */
export function shut(L: Layout, cat: number) {
  const [x, y, w, h] = [L.robot - 104, 300, 208, L.stand - 300];
  ell(L.robot, L.stand + 4, 116, 12, P.shade);
  rr(x, y, w, h, 6, P.steel);
  for (let i = 0; i < 9; i++) rr(x + 12, y + 20 + i * 21, w - 24, 17, 3, P.grey);
  rr(x + w / 2 - 24, y + h - 20, 48, 9, 4, P.ink);
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.roundRect(x - 14 + (i * (w + 28)) / 6, y - 14, (w + 28) / 6, 46, [0, 0, 16, 16]);
    fill(i % 2 ? P.white : P.blue);
  }
  rr(x - 18, y - 22, w + 36, 14, 5, P.blue);
  ell(cat, L.floor + 6, 96, 10, P.shade);
}
/* thin banknotes, one on the other */
export function stack(x: number, floor: number, notes: number, thick: number) {
  for (let i = 0; i < notes; i++) {
    const left = x + (((i * 53 + 17) % 19) - 9),
      y = floor - (i + 1) * thick;
    rr(left - 84, y, 168, thick, 1.5, i % 2 ? P.note : P.notes);
    rr(left - 20, y + thick * 0.2, 40, thick * 0.6, 1, P.note2);
  }
}
/* what goes wrong, small, on its button */
export function icon(c: HTMLCanvasElement) {
  const dots = Math.min(3, devicePixelRatio || 1),
    [w, h] = [c.clientWidth, c.clientHeight],
    k = (h / 100) * dots;
  [c.width, c.height] = [w * dots, h * dots];
  use(c.getContext('2d')!, true);
  g.setTransform(k, 0, 0, k, 0, 0);
  if (c.dataset.icon === 'toy') return toy(70, 82, 0, 0, 1);
  g.translate(38, 50);
  g.scale(1.3, 1.3);
  g.fillStyle = P.steel;
  g.fillRect(-20, -17, 22, 9);
  g.fillRect(-20, 8, 22, 9);
  rr(0, -31, 40, 62, [6, 20, 20, 6], P.yellow);
  rr(34, -13, 30, 26, 8, P.yellow);
  g.fillStyle = P.ink;
  g.fillRect(12, -14, 5, 28);
  g.fillRect(22, -14, 5, 28);
}
