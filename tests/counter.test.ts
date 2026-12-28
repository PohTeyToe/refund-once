// The drawing may not tell another story than the data. A hand pulls the plug at every moment of a round here, and the
// cat has to walk off with what was measured. And every sentence about the seven is held against their own runs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { answer, ASKS, ending, short } from '../src/answers.ts';
import { type Point, TALL, WIDE } from '../src/counter.ts';
import { Film, ROUNDS } from '../src/film.ts';
import { CRASHES } from '../src/guards.ts';
import { ACCIDENTS, pageData } from '../src/page-data.ts';

const json = (f: string) => JSON.parse(readFileSync(new URL(`../data/frameworks/${f}`, import.meta.url), 'utf8'));
const results = json('results.json');
const { robots } = pageData(results, json('cases.json'));
const DT = 1 / 120;

test('pulled at any moment, it pays as often as the real ones did', () => {
  const seen = new Set<Point>();
  for (const L of [WIDE, TALL])
    for (const check of [false, true])
      for (let at = 0.05; at < 6; at += 1 / 20) {
        const film = new Film(L);
        film.setCheck(check, 'hand');
        let pulled = false, point: Point | null = null;
        while (film.t < 30 && !film.last) {
          film.lastHand = film.t; // the hand stays on it, so nobody else joins in
          if (!pulled && film.t >= at) {
            film.cut('hand');
            pulled = true;
            point = film.point;
          }
          film.step(DT);
        }
        if (!film.last?.crashes || !point) continue; // it was already over
        assert.ok(CRASHES[point], point);
        // All seven ended the same way here, every time.
        const cells = results.cells.filter((c: any) => c.arm === (check ? 'order' : 'unguarded') && c.point === point);
        assert.equal(cells.length, robots.length);
        for (const c of cells) assert.equal(film.last.paid === 2 ? c.paidTwice : c.refundedOnce, c.runs, `${c.config}, ${point}, pulled at ${at.toFixed(2)} s`);
        seen.add(point);
      }
  for (const point of ['KM', 'K1', 'KP', 'K2', 'K3'] as const) assert.ok(seen.has(point), `never pulled at ${point}`);
});

test('every sentence about the seven quotes the data, and no case is filled in', () => {
  const said = ASKS.map((ask) => ACCIDENTS.map((accident) => answer(robots, ask, accident).join('')));
  assert.deepEqual(said, [
    ['Unplugged right after paying: all seven paid twice in 20 of 20 tests each.', 'Same toy, second visit: all seven paid twice in 20 of 20 tests each.'],
    ['Unplugged right after paying: six paid once in 20 of 20 tests each. CrewAI’s robot gets no visit number.', 'Same toy, second visit: a new number, so six paid twice in 20 of 20 tests each.'],
    ['Unplugged right after paying: all seven paid once in 20 of 20 tests each.', 'Same toy, second visit: all seven paid once in 20 of 20 tests each.'],
  ]);
  for (const ask of ASKS)
    for (const accident of ACCIDENTS) {
      const cells = results.cells.filter((c: any) => c.arm === ask && c.point === accident);
      assert.equal(robots.filter((r) => ending(r, ask, accident)).length, cells.length);
    }
  // Should the data ever change, whoever ends differently is named.
  const changed = structuredClone(robots);
  changed[1].arms.unguarded!.K2 = [3, 17, 20];
  const text = answer(changed, 'unguarded', 'K2').join('');
  assert.match(text, /six paid twice in 20 of 20 tests each\. LangGraph paid twice in 3 of 20 tests\./);
  assert.equal(new Set(robots.map((r) => short(r.name))).size, robots.length);
});

test('left alone, the film goes through its rounds, each in 12 seconds, and never shows more than was measured', () => {
  for (const L of [WIDE, TALL]) {
    const film = new Film(L), ends: Record<string, string> = {};
    let round = film.round, since = 0;
    while (Object.keys(ends).length < ROUNDS.length && film.t < 100) {
      film.step(DT);
      assert.ok(film.pile <= 2 && film.events <= 1 && !film.beyond && film.shows !== 'And again', `${film.round}: ${film.pile} banknotes, ${film.events} crashes`);
      if (film.round === round) continue;
      ends[round] = film.last!.paid > 1 ? 'twice' : 'once';
      assert.ok(film.t - since <= 12, `${round} takes ${(film.t - since).toFixed(1)} s`);
      [round, since] = [film.round, film.t];
    }
    assert.deepEqual(ends, { trick: 'twice', tail: 'twice', check: 'once', queue: 'twice' });
  }
});

test('more crashes than were measured are never left standing without saying so', () => {
  for (let first = 1; first < 4; first += 0.1) {
    const film = new Film(WIDE);
    let crashes = 0;
    while (film.t < 30 && film.order === 1045) {
      film.lastHand = film.t;
      if (film.plug.in && film.t > first + crashes * 1.7 && crashes < 4) film.cut('hand'), crashes++;
      film.step(DT);
      if (film.pile > 2) assert.ok(film.beyond, `${film.pile} banknotes and no word about it${film.leaving ? ', on the way out' : ''}`);
    }
  }
});

test('while the headline says once, the cat never sits on more than one banknote, whenever the switch is flipped', () => {
  for (const L of [WIDE, TALL])
    for (let at = 0.1; at < 24; at += 0.15) {
      const film = new Film(L);
      while (film.t < at) film.step(DT);
      const was = film.check;
      film.setCheck(true, 'hand');
      let waited = 0;
      for (let i = 0; i < 120 * 4 && film.check; i++) {
        film.step(DT);
        if (film.rule) assert.ok(film.pile <= 1 && !film.swept && !/twice|again/i.test(film.shows), `switched on at ${at.toFixed(2)} s: ${film.pile} banknotes, the till says "${film.shows}"`);
        else waited += DT;
      }
      assert.ok(was || waited < 1, `switched on at ${at.toFixed(2)} s: the headline took ${waited.toFixed(1)} s`);
    }
});

test('switched on and let go: the cat tries it first, gets nothing, and only then turns it off', () => {
  for (const at of [0.3, 1.5, 3, 5, 7, 10, 14]) {
    const film = new Film(WIDE);
    while (film.t < at) film.step(DT);
    if (film.check) continue;
    film.setCheck(true, 'hand');
    let helped = false;
    while (film.check && film.t < at + 40) {
      film.step(DT);
      if (film.shows === 'Already paid' && film.events) helped = true;
    }
    assert.ok(helped, `switched on at ${at} s: off again before it helped`);
    assert.ok(!film.check, `switched on at ${at} s: never off again`);
  }
});

test('no hand can get them stuck', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 16; run++) {
    const s = new Film(run % 2 ? WIDE : TALL);
    let order = 0;
    for (let i = 0; i < 120 * 40; i++) {
      s.step(DT);
      // A round never inherits money, and nothing is paid that wasn't counted.
      const money = s.pile + s.fly.filter((f) => !f.guest).length;
      assert.ok(s.leaving ? !s.fly.length : money <= s.paid, `run ${run}: ${money} banknotes after ${s.paid} payments`);
      if (s.order !== order) assert.equal(money + s.paid, 0, `run ${run}: starts with money`);
      order = s.order;
      if (random() > 0.006) continue;
      const k = random();
      if (k < 0.4) s.plug.in ? s.cut('hand') : s.plugIn('hand');
      else if (k < 0.5) s.stroke();
      else if (k < 0.6) s.grab(), s.drag(random() * 900, random() * 700);
      else if (k < 0.7) s.letGo();
      else s.setCheck(random() < 0.5, 'hand');
    }
    if (s.plug.by === 'hand') s.letGo();
    const { t } = s, from = s.order;
    while (s.order < from + 2 && s.t < t + 60) s.step(DT);
    assert.ok(s.order >= from + 2, `run ${run}: stuck in ${s.R.phase}, plug ${s.plug.in}, toy ${s.item.at}`);
    for (const o of [s.R, s.C]) for (const [k, v] of Object.entries(o)) assert.ok(typeof (v as any)?.v !== 'number' || Number.isFinite((v as any).v), k);
  }
});
