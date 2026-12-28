// The page paints a piece of the picture again only when something it depends on has changed, and only inside its box
// (PARTS in src/draw.ts). Here everything that is painted gets written down, while hands do what they like.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Layout, TALL, WIDE } from '../src/counter.ts';
import { PARTS, use } from '../src/draw.ts';
import { Film } from '../src/film.ts';

type Matrix = [number, number, number, number, number, number];
/** A canvas that paints nothing, but knows where it would have. */
function notebook() {
  let m: Matrix = [1, 0, 0, 1, 0, 0], path: [number, number][] = [], at: [number, number] = [0, 0], clip = [-1e9, -1e9, 1e9, 1e9];
  const kept: [Matrix, number[]][] = [], seen: { points: [number, number][]; colour: string }[] = [];
  const by = (n: Matrix) => (m = [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]);
  const go = (x: number, y: number) => (path.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]), (at = [x, y]));
  const curve = (f: (u: number) => [number, number]) => { for (let u = 1; u <= 16; u++) go(...f(u / 16)); };
  const put = (points: [number, number][], wide: number, colour: string) => {
    const w = (wide / 2) * Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3]));
    if (points.length) seen.push({ colour, points: points.flatMap(([x, y]) => [[x - w, y - w], [x + w, y + w]] as [number, number][]).map(([x, y]) => [Math.min(Math.max(x, clip[0]), clip[2]), Math.min(Math.max(y, clip[1]), clip[3])]) });
  };
  const box = (x: number, y: number, w: number, h: number) => { for (const [a, b] of [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]) go(a, b); };
  const ctx: any = {
    lineWidth: 1, fillStyle: '', strokeStyle: '', font: '',
    save: () => kept.push([[...m] as Matrix, clip]), restore: () => ([m, clip] = kept.pop()!),
    translate: (x: number, y: number) => by([1, 0, 0, 1, x, y]), scale: (x: number, y: number) => by([x, 0, 0, y, 0, 0]),
    rotate: (r: number) => by([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), transform: (...n: Matrix) => by(n),
    beginPath: () => (path = []), closePath: () => {}, moveTo: go, lineTo: go, setLineDash: () => {},
    rect: box, roundRect: box,
    quadraticCurveTo(a: number, b: number, x: number, y: number) { const [p, q] = at; curve((u) => [(1 - u) ** 2 * p + 2 * u * (1 - u) * a + u * u * x, (1 - u) ** 2 * q + 2 * u * (1 - u) * b + u * u * y]); },
    bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number) { const [p, q] = at; curve((u) => [(1 - u) ** 3 * p + 3 * u * (1 - u) ** 2 * a + 3 * u * u * (1 - u) * c + u ** 3 * x, (1 - u) ** 3 * q + 3 * u * (1 - u) ** 2 * b + 3 * u * u * (1 - u) * d + u ** 3 * y]); },
    ellipse(x: number, y: number, a: number, b: number, r: number, from: number, to: number) { for (let i = 0; i <= 16; i++) { const t = from + ((to - from) * i) / 16; go(x + a * Math.cos(t) * Math.cos(r) - b * Math.sin(t) * Math.sin(r), y + a * Math.cos(t) * Math.sin(r) + b * Math.sin(t) * Math.cos(r)); } },
    arc(x: number, y: number, r: number, from: number, to: number) { ctx.ellipse(x, y, r, r, 0, from, to); },
    clip() { const [xs, ys] = [path.map((p) => p[0]), path.map((p) => p[1])]; clip = [Math.max(clip[0], Math.min(...xs)), Math.max(clip[1], Math.min(...ys)), Math.min(clip[2], Math.max(...xs)), Math.min(clip[3], Math.max(...ys))]; },
    fill: () => put(path, 0, ctx.fillStyle), stroke: () => put(path, ctx.lineWidth, ctx.strokeStyle),
    fillRect(x: number, y: number, w: number, h: number) { const was = path; path = []; box(x, y, w, h); put(path, 0, ctx.fillStyle); path = was; },
    fillText(t: string, x: number, y: number) { const s = parseFloat(ctx.font.match(/([\d.]+)px/)[1]), w = t.length * s * 0.5, was = path; path = []; box(ctx.textAlign === 'center' ? x - w / 2 : x, y - s / 2, w, s); put(path, 0, t); path = was; },
  };
  return { ctx, seen };
}

/** Everything a visitor can do, at any time, always the same. */
function* visits(L: Layout) {
  let seed = L.tall ? 5 : 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const handy of [false, true]) {
    const film = new Film(L);
    for (let i = 0; i < 120 * 40; i++) {
      film.step(1 / 120);
      if (handy && random() < 0.02) {
        const k = random();
        if (k < 0.25) film.plug.in ? film.cut('hand') : film.plugIn('hand');
        else if (k < 0.65) film.grab(), film.drag(random() * L.W, random() * L.bottom);
        else if (k < 0.85) film.letGo();
        else if (k < 0.93) film.stroke();
        else film.setCheck(random() < 0.5, 'hand');
      }
      if (i % 9 === 0) yield film;
    }
  }
}

test('every piece stays inside its box, and looks the same as long as nothing it depends on has changed', () => {
  for (const L of [WIDE, TALL]) {
    const before: { look: string; seen: { points: [number, number][]; colour: string }[] }[] = [];
    let compared = 0;
    for (const film of visits(L))
      PARTS.forEach((part, i) => {
        const box = part.box(film);
        if (!box) return void delete before[i];
        const { ctx, seen } = notebook();
        use(ctx, film.power);
        part.paint(film, false);
        for (const { points } of seen)
          for (const [x, y] of points)
            assert.ok(x >= box[0] - 1 && y >= box[1] - 1 && x <= box[2] + 1 && y <= box[3] + 1, `${L.tall ? 'phone' : 'laptop'}, ${film.t.toFixed(2)} s: the ${part.name} is painted at ${x.toFixed()}, ${y.toFixed()}, outside ${box.map((v) => v.toFixed())}`);
        const look = `${film.power} ${part.needs(film).join()}`, was = before[i];
        if (was?.look === look) {
          compared++;
          assert.equal(seen.length, was.seen.length, part.name);
          seen.forEach((s, j) => {
            assert.equal(s.colour, was.seen[j].colour, part.name);
            s.points.forEach((p, n) => assert.ok(Math.hypot(p[0] - was.seen[j].points[n][0], p[1] - was.seen[j].points[n][1]) < 1.5, `${film.t.toFixed(2)} s: the ${part.name} has moved, but wouldn't be painted again`));
          });
        } else before[i] = { look, seen };
      });
    assert.ok(compared > 1000);
  }
});
