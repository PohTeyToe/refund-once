// The drawing may not tell another story than the data: here a hand pulls the plug at every moment of a round and
// brings the toy back at every moment, and whatever the cat walks off with has to be what was measured.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { answer, ending, GUARD } from '../src/answers.ts';
import { type Check, type Layout, type Point, TALL, WIDE } from '../src/counter.ts';
import { Film, ROUNDS } from '../src/film.ts';
import { CRASHES } from '../src/guards.ts';
import { pageData, POINTS } from '../src/page-data.ts';
import { CHECKS, type Result, Seven, TALL_SEVEN, WIDE_SEVEN } from '../src/seven.ts';

const json = (f: string) => JSON.parse(readFileSync(new URL(`../data/frameworks/${f}`, import.meta.url), 'utf8'));
const { robots } = pageData(json('results.json'), json('cases.json'));
const lacks = (tool: number, check: Check) => !ending(robots[tool], check, 'K2');
const seven = (L: Layout) => new Seven(L, robots.map((r) => r.name), lacks);
const DT = 1 / 120;

/** One round with a hand on it the whole time, so that nobody else joins in. */
function round(L: Layout, tool: number, check: Check, hand: (s: Seven) => boolean): Result | null {
  const s = seven(L);
  s.check = check;
  if (tool) s.choose(tool);
  s.touched();
  for (let done = false; s.t < 30 && !s.last; s.step(DT)) {
    s.lastHand = s.t;
    if (!done && !s.leaving) done = hand(s);
  }
  return s.last;
}

test('pulled at any moment, it pays as often as the real ones did', () => {
  const seen = new Set<Point>();
  for (const L of [WIDE_SEVEN, TALL_SEVEN])
    for (const check of CHECKS)
      for (let at = 0.05; at < 6; at += 1 / 20) {
        const last = round(L, 0, check, (s) => s.t >= at && (s.cut('hand'), true));
        if (!last) continue; // the cat was already leaving
        const point = last.point as Point, [twice, , runs] = ending(robots[0], check, point)!;
        assert.equal(last.paid, twice === runs ? 2 : 1, `${check}, pulled at ${at.toFixed(2)} s (${point})`);
        seen.add(point);
      }
  assert.deepEqual([...seen].sort(), POINTS.filter((p) => p !== 'DUP').sort());
});

test('every tool, every check: a crash right after paying, and the same toy again', () => {
  robots.forEach((robot, tool) => {
    for (const check of CHECKS)
      for (const point of ['K2', 'DUP'] as const) {
        const last = round(tool % 2 ? TALL_SEVEN : WIDE_SEVEN, tool, check, (s) => {
          if (point === 'K2') return s.R.phase === 'danger' && !s.fly.length && (s.cut('hand'), true);
          return s.t > 1.2 && (s.bringBack(), true);
        })!;
        const its = ending(robot, check, point), name = `${robot.name}, ${check}, ${point}`;
        if (!its) {
          assert.equal(last.point, 'cannot', name);
          continue;
        }
        assert.equal(last.point, point, name);
        assert.equal(last.paid, its[0] === its[2] ? 2 : 1, name);
      }
  });
});

test('every sentence quotes the data, and no case is filled in', () => {
  const { cells } = json('results.json');
  const ids = [...new Set(cells.map((c: any) => c.config))] as string[];
  robots.forEach((robot, tool) => {
    for (const check of CHECKS)
      for (const point of POINTS) {
        const said = answer(robots, { tool, check, point }).join('');
        const own = cells.filter((c: any) => c.arm === GUARD[check] && c.point === point);
        const mine = ids.map((id) => own.find((c: any) => c.config === id)).filter((c) => c && c.runs);
        const its = ending(robot, check, point);
        if (!its) {
          assert.match(said, /can’t do that/);
          assert.equal(mine.length, robots.length - 1, 'only one of them lacks it');
          continue;
        }
        assert.ok(CRASHES[point], point);
        assert.ok(its[0] === its[2] || its[1] === its[2], `${robot.name} ${check} ${point} is mixed: the page needs a sentence for that`);
        assert.ok(said.includes(its[0] ? `paid twice, ${its[0]} of ${its[2]} times` : `paid once, ${its[1]} of ${its[2]} times`), said);
        assert.ok(mine.some((c) => c.paidTwice === its[0] && c.refundedOnce === its[1] && c.runs === its[2]), said);
      }
  });
  assert.match(answer(robots, { tool: 0, check: 'nothing', point: 'many' }).join(''), /Not measured/);
});

test('left alone, the film goes through its rounds, each in 12 seconds, and never counts past two', () => {
  for (const L of [WIDE, TALL]) {
    const film = new Film(L), ends: Record<string, string> = {};
    let round = film.round, since = 0;
    while (Object.keys(ends).length < ROUNDS.length && film.t < 100) {
      film.step(DT);
      assert.ok(!/\d+ times/.test(film.shows), film.shows);
      if (film.paid > 1) assert.equal(film.word, 'twice');
      if (film.round === round) continue;
      ends[round] = film.word;
      assert.ok(film.t - since <= 12, `${round} takes ${(film.t - since).toFixed(1)} s`);
      [round, since] = [film.round, film.t];
    }
    assert.deepEqual(ends, { trick: 'twice', early: 'once', greedy: 'twice', check: 'once', queue: 'twice', late: 'once' });
  }
});

test('a hand on the film decides it too, and with the switch on it is always once', () => {
  for (const check of [false, true])
    for (let at = 0.05; at < 6; at += 1 / 20) {
      const film = new Film(WIDE);
      film.setCheck(check, 'hand');
      let phase = '';
      while (film.t < 30 && !film.last) {
        film.lastHand = film.t;
        if (!phase && film.t >= at) {
          phase = film.R.phase;
          film.cut('hand');
        }
        film.step(DT);
      }
      if (film.last?.crashed) assert.equal(film.last.paid, phase === 'danger' && !check ? 2 : 1, `${phase} at ${at.toFixed(2)} s`);
    }
});

test('no hand can get them stuck', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 24; run++) {
    const s = run % 2 ? new Film(run % 4 > 1 ? WIDE : TALL) : seven(run % 4 ? WIDE_SEVEN : TALL_SEVEN);
    for (let i = 0; i < 120 * 40; i++) {
      s.step(DT);
      if (random() > 0.006) continue;
      const k = random();
      if (k < 0.4) s.plug.in ? s.cut('hand') : s.plugIn('hand');
      else if (k < 0.5) s.stroke();
      else if (k < 0.6) s.grab(), s.drag(random() * 900, random() * 700);
      else if (k < 0.7) s.letGo();
      else if (s instanceof Film) s.setCheck(random() < 0.5, 'hand');
      else if (k < 0.8) s.bringBack();
      else if (k < 0.9) s.choose(Math.floor(random() * 7));
      else s.setCheck(CHECKS[Math.floor(random() * 3)]);
    }
    if (s.plug.by === 'hand') s.letGo();
    const { order, t } = s;
    while (s.order < order + 2 && s.t < t + 60) s.step(DT);
    assert.ok(s.order >= order + 2, `run ${run}: stuck in ${s.R.phase}, plug ${s.plug.in}, toy ${s.item.at}`);
    for (const o of [s.R, s.C]) for (const [k, v] of Object.entries(o)) assert.ok(typeof (v as any)?.v !== 'number' || Number.isFinite((v as any).v), k);
  }
});
