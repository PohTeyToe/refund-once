// The refund counter, as a small honest simulation. What the robot is doing lives in a generator, and losing
// power throws that generator away. What survives a pulled plug is what would in real life: the money that left the
// till, the till's own memory of it, and what the robot had already written on its list.
// No DOM and no imports besides types, so the tests can play it in plain Node (tests/counter.test.ts).

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));

/** A value on a spring: frequency in Hz, damping. */
export class Spring {
  v: number;
  to: number;
  d = 0;
  f: number;
  z: number;
  constructor(v: number, f = 3, z = 0.7) {
    this.v = this.to = v;
    this.f = f;
    this.z = z;
  }
  step(dt: number, rate = 1) {
    const w = 6.2832 * Math.min(9, this.f * rate);
    this.d += (w * w * (this.to - this.v) - 2 * this.z * w * this.d) * dt;
    this.v += this.d * dt;
  }
  set(v: number) {
    this.v = this.to = v;
    this.d = 0;
  }
}
const s = (v: number, f?: number, z?: number) => new Spring(v, f, z);

/** Wait this many seconds, or until this is true. */
type Wait = number | (() => boolean);
export type Act<T = void> = Generator<Wait, T, void>;
class Script {
  private g: Act | null = null;
  private w = 0;
  private until: (() => boolean) | null = null;
  step(dt: number) {
    this.w -= dt;
    for (let i = 0; i < 30 && this.g; i++) {
      if (this.until) {
        if (!this.until()) return;
        this.until = null;
      } else if (this.w > 0) return;
      const r = this.g.next();
      if (r.done) return this.stop();
      if (typeof r.value === 'function') this.until = r.value;
      else this.w = r.value;
    }
  }
  play(g: Act) {
    this.g = g;
    this.w = 0;
    this.until = null;
  }
  stop() {
    this.g = null;
  }
}

/** Where everything stands, in the drawing's own units. */
export type Layout = {
  tall: boolean;
  W: number;
  /** The first line worth showing, and the last. */
  top: number;
  bottom: number;
  wallY: number;
  floor: number;
  stand: number;
  socket: { x: number; y: number };
  box: number;
  plug: number;
  cat: number;
  counter: { x: number; y: number; bottom: number };
  toy: number;
  till: { x: number; s: number };
  robot: number;
  /** Where the robot's idle hand goes. On a phone it is tucked away behind the counter. */
  rest: { x: number; y: number };
  list: { x: number; y: number; s: number };
  win: { x: number; y: number; w: number; h: number } | null;
  /** The plug's label, where it has a place of its own. */
  label: { x: number; y: number; w: number; h: number } | null;
  /** What wasn't measured, on the wall above the cat: x, y and width. */
  limit: [number, number, number];
  /** What a hand can press on the counter's front. */
  press: [number, number][];
  next: number;
  guest: number;
  still?: boolean;
};
export const WIDE: Layout = {
  tall: false,
  W: 1300,
  top: 0,
  bottom: 718,
  wallY: 602,
  floor: 684,
  stand: 552,
  socket: { x: 196, y: 556 },
  box: 176,
  plug: 1.4,
  cat: 432,
  counter: { x: 566, y: 492, bottom: 690 },
  toy: 632,
  till: { x: 762, s: 1 },
  robot: 960,
  rest: { x: 844, y: 466 },
  list: { x: 1176, y: 262, s: 1 },
  win: { x: 92, y: 56, w: 216, h: 230 },
  label: null,
  limit: [334, 92, 300],
  press: [[640, 606]],
  next: 246,
  guest: 1.12,
};
/** A phone, held upright. The label for the plug lies on the floor, where the cat can't sit in front of it. */
export const TALL: Layout = {
  tall: true,
  W: 576,
  top: 160,
  bottom: 1050,
  wallY: 864,
  floor: 950,
  stand: 792,
  socket: { x: 62, y: 836 },
  box: 140,
  plug: 1.15,
  cat: 222,
  counter: { x: 322, y: 750, bottom: 956 },
  toy: 374,
  till: { x: 438, s: 0.8 },
  robot: 464,
  rest: { x: 370, y: 800 },
  list: { x: 446, y: 258, s: 0.98 },
  win: { x: 44, y: 118, w: 200, h: 236 },
  label: { x: 16, y: 972, w: 268, h: 66 },
  limit: [24, 400, 300],
  press: [[362, 850]],
  next: 104,
  guest: 1,
};

type Phase = 'pre' | 'reach' | 'giving' | 'danger' | 'safe' | 'done' | 'off';
/** The measured case a pulled plug belongs to (CRASHES in guards.ts). */
export type Point = 'KM' | 'K1' | 'KP' | 'K2' | 'K3' | 'KR';
type Paw = { x: Spring; y: Spring; out: boolean };

export const makeRobot = (L: Layout) => ({
  phase: 'pre' as Phase,
  rate: 1,
  held: null as null | 'note' | 'toy',
  writing: false,
  hx: s(0, 3, 0.5),
  hy: s(0, 3.2, 0.42),
  tilt: s(0, 3, 0.45),
  lx: s(-0.5, 5, 0.8),
  ly: s(0, 5, 0.8),
  lid: s(0, 6, 0.8),
  brow: s(0, 5, 0.7),
  up: s(0, 5, 0.5),
  smile: s(0.6, 4, 0.7),
  lean: s(0, 2.6, 0.5),
  sq: s(0, 4.5, 0.3),
  drop: s(0, 3, 0.4),
  
  gx: s(L.rest.x, 3.3, 0.74),
  gy: s(L.rest.y, 3.3, 0.74),
  rx: s(L.robot + 112, 2.8, 0.74),
  ry: s(L.stand - 70, 2.8, 0.74),
  rot: s(0, 3.6, 0.6),
});
export type Robot = ReturnType<typeof makeRobot>;
export const makeCat = (x: number, floor: number) => ({
  x,
  walk: null as null | { from: number; to: number; t: number; d: number },
  hops: 0,
  meow: 0,
  busy: false,
  told: false,
  fast: 1,
  tries: 0,
  ground: null as number | null,
  lift: s(0, 4.2, 0.42),
  sq: s(0, 4.2, 0.26),
  lean: s(0, 3.4, 0.6),
  roll: s(0, 2.7, 0.45),
  hop: s(0, 4, 0.5),
  tail: s(0, 3, 0.35),
  /** 1: the tail is stretched out to its tip, up to something. */
  reach: s(0, 3.2, 0.8),
  tipX: s(x - 110, 6, 0.75),
  tipY: s(floor - 100, 6, 0.75),
  hx: s(x, 5, 0.75),
  hy: s(floor - 205, 5, 0.7),
  lx: s(0.4, 5.5, 0.8),
  ly: s(0, 5.5, 0.8),
  tilt: s(0, 3.6, 0.5),
  cheek: s(0, 6, 0.4),
  ear: s(0, 5, 0.45),
  wide: s(0, 6, 0.5),
  pupil: s(0.6, 6, 0.8),
  lid: s(0, 8, 0.9),
  sly: s(0, 6, 0.8),
  low: s(0, 6, 0.9),
  mouth: s(0, 8, 0.7),
  smile: s(0, 5, 0.7),
  pL: { x: s(x - 26, 6, 0.75), y: s(floor - 6, 6, 0.75), out: false } as Paw,
  pR: { x: s(x + 26, 6, 0.75), y: s(floor - 6, 6, 0.75), out: false } as Paw,
});
export type Cat = ReturnType<typeof makeCat>;

/** Where the cat's body and head are, given how it leans, rolls, hops and what it sits on. */
export function catGeom(C: Cat, floor: number) {
  const [W, H, R] = [132 * (1 - C.sq.v * 0.5), 172 * (1 + C.sq.v), C.roll.v];
  const [fl, px] = [floor - C.lift.v - C.hop.v, C.x + C.lean.v * 0.25];
  return { W, H, px, fl, top: [px + Math.sin(R) * H * 0.93 + C.lean.v * 0.75, fl - Math.cos(R) * H * 0.93] as [number, number] };
}
const springs = (o: object, dt: number, rate: (key: string) => number) => {
  for (const [k, v] of Object.entries(o)) if (v instanceof Spring) v.step(dt, rate(k));
};
export function stepCat(C: Cat, floor: number, dt: number, t: number) {
  if (C.walk) {
    const k = C.walk,
      u = Math.min(1, (k.t += dt / k.d));
    C.x = k.from + (k.to - k.from) * ease(u);
    C.hops = Math.abs(Math.sin(u * Math.PI * 2)) * 30;
    if (u >= 1) {
      C.walk = null;
      C.hops = 0;
      C.sq.d -= 1;
    }
  }
  if (C.meow > 0) C.meow -= dt;
  C.mouth.to = C.meow > 0 ? 1 : 0;
  C.tail.to = 0.5 * Math.sin(t * 2.1);
  C.hop.to = C.hops;
  const G = catGeom(C, floor);
  C.hx.to = G.top[0] + C.lx.v * 12;
  C.hy.to = G.top[1] - 36 + C.ly.v * 7;
  if (C.walk) {
    C.hx.v += (C.hx.to - C.hx.v) * Math.min(1, dt * 22);
    C.hy.v += (C.hy.to - C.hy.v) * Math.min(1, dt * 22);
  }
  // Paws that aren't busy ride along, or a hop would leave them on the floor.
  const rise = G.fl - (C.ground ?? G.fl);
  C.ground = G.fl;
  for (const [paw, side] of [
    [C.pL, -1],
    [C.pR, 1],
  ] as [Paw, number][]) {
    if (!paw.out) {
      paw.y.v += rise;
      paw.x.to = C.x + side * 27;
      paw.y.to = G.fl - 6;
      if (C.walk) {
        paw.x.set(paw.x.to);
        paw.y.set(paw.y.to);
      }
    }
    paw.x.step(dt, C.fast);
    paw.y.step(dt, C.fast);
  }
  springs(C, dt, (k) => (k === 'lift' ? 1 : C.fast));
  if (C.hop.v < 0) {
    C.hop.v = 0;
    C.hop.d = 0;
  }
}
const FACE = { ear: 0, wide: 0, pupil: 0.6, lid: 0, sly: 0, low: 0, smile: 0, tilt: 0, cheek: 0 };
export function face(C: Cat, o: Partial<typeof FACE> = {}) {
  for (const [k, v] of Object.entries({ ...FACE, ...o })) C[k as keyof typeof FACE].to = v;
}

export const NOTE = 26; // how high one banknote lifts the cat

/** Nothing that moves is ever above this. */
export const highest = (L: Layout) => Math.min(L.list.y - 104, L.stand - 400);

/** One counter, one robot, one cat. What they get up to is decided in film.ts. */
export abstract class Counter {
  readonly L: Layout;
  t = 0;
  lastHand = -99;
  /** Somebody touched something in this round. */
  handled = false;
  order: number;
  /** The switch: it asks the till about the number before it pays. */
  check = false;
  /** How often money left the till for this order. */
  paid = 0;
  written = false;
  scribble = 0;
  /** Pulled plugs and second visits in this round, and the case the first of them was. */
  events = 0;
  point: Point | null = null;
  leaving = false;
  power = true;
  shows = '';
  plug = { in: true, x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, by: null as null | 'cat' | 'tail' | 'hand', slack: 0, out: -9 };
  drawer = s(0, 5, 0.45);
  ping = s(0, 6, 0.3);
  /** The till's sign: 0 faces the customer, 1 the robot. */
  turn = s(0, 3.4, 0.6);
  roll = 1;
  R: Robot;
  C: Cat;
  item: { at: 'mouth' | 'counter' | 'claw' | 'gone'; x: Spring; y: Spring; r: Spring };
  fly: { t: number; x: number; y: number; r: number; guest?: boolean }[] = [];
  pile = 0;
  protected robotDoes = new Script();
  protected catDoes = new Script();
  protected then = new Script();

  constructor(L: Layout, order: number) {
    this.L = L;
    this.order = order;
    this.plug.x = L.socket.x;
    this.plug.y = L.socket.y;
    this.R = makeRobot(L);
    this.C = makeCat(L.cat - 150, L.floor);
    this.C.walk = { from: L.cat - 150, to: L.cat, t: 0, d: 0.36 };
    this.item = { at: 'mouth', x: s(L.toy, 5, 0.6), y: s(L.counter.y, 5, 0.6), r: s(0, 4, 0.4) };
  }
  protected begin() {
    this.robotDoes.play(this.robot());
    this.catDoes.play(this.cat());
  }

  /* What differs between the film and the seven. */
  /** Nobody has touched anything for a while: they get on with it by themselves. */
  abstract get alone(): boolean;
  /** The cat may try something. */
  protected abstract get eager(): boolean;
  protected abstract rate(): number;
  /** How the cat pulls the plug right now (see `pull`), or null. */
  protected abstract scheme(): number | 'tail' | null;
  /** Something else the cat wants to do first. */
  protected abstract whim(): Act | null;
  /** The robot has seen what is on the counter. */
  protected abstract consider(w: (t: number) => number): Act;
  /** The round is over, and the cat has shown what it thinks of it. */
  protected abstract settled(): Act;
  protected abstract next(): Act;
  protected again(): void {}

  protected fresh() {
    this.paid = 0;
    this.written = false;
    this.scribble = 0;
    this.shows = '';
    this.events = 0;
    this.point = null;
    this.handled = false;
    this.turn.to = 0;
    this.C.tries = 0;
    this.C.told = false;
    this.C.fast = 1;
  }

  /* ---- the plug ---- */
  private moment(): Point {
    const p = this.R.phase;
    if (this.fly.some((f) => !f.guest)) return 'KP'; // the money is still on its way
    return p === 'pre' ? 'KM' : p === 'reach' || p === 'giving' ? 'K1' : p === 'danger' ? 'K2' : p === 'safe' ? 'K3' : 'KR';
  }
  cut(by: 'cat' | 'tail' | 'hand') {
    const { plug: p, L, R } = this;
    if (by === 'hand') this.touched();
    if (!p.in) return;
    if (!this.leaving && !this.events++) this.point = this.moment();
    Object.assign(p, { in: false, by: by === 'hand' ? null : by, slack: 1, out: this.t, x: L.socket.x + 42 });
    if (by === 'hand') Object.assign(p, { vx: 460, vy: -330, va: 5 });
    this.power = false;
    this.robotDoes.stop();
    R.phase = 'off';
    R.writing = false;
    if (!this.written) this.scribble = 0;
    R.rate = 1;
    for (const k of [R.gx, R.gy, R.rx, R.ry]) [k.f, k.z] = [1.9, 0.26];
    R.gx.to = L.robot - 84;
    R.gy.to = L.counter.y - (R.held ? 44 : 14); // a banknote doesn't hang over the switch
    R.rx.to = L.robot + 98;
    R.ry.to = L.stand - 40;
    R.rot.to = 0.2;
    R.hx.to = -24;
    R.hy.to = 40;
    R.hy.d += 260;
    R.tilt.to = -0.3;
    R.lean.to = -14;
    R.sq.d -= 1.1;
    R.lid.to = 0.55;
    R.brow.to = -0.2;
    R.up.to = R.smile.to = R.lx.to = 0;
    R.ly.to = 0.6;
    R.drop.to = 24;
    this.C.told = false;
    if (!this.leaving) this.then.stop();
    if (by === 'hand') this.catDoes.play(this.startled());
  }
  plugIn(by: 'cat' | 'hand') {
    if (by === 'hand') this.touched();
    if (this.plug.in) return;
    Object.assign(this.plug, { in: true, by: null, ...this.L.socket, a: 0, vx: 0, vy: 0, va: 0 });
    this.power = true;
    if (!this.leaving) this.robotDoes.play(this.robot()); // otherwise it starts with the next one
  }
  grab() {
    this.touched();
    if (this.plug.in) this.cut('hand');
    this.plug.by = 'hand';
  }
  drag(x: number, y: number) {
    const p = this.plug;
    if (p.by !== 'hand') return;
    this.touched();
    p.x = x - 28;
    p.y = clamp(y, highest(this.L) + 90, this.lowest);
    p.a = clamp((p.x - this.L.socket.x) / 500, -0.5, 0.6);
    this.level();
  }
  /** The plug's other end doesn't go through the floor, whoever has it. */
  private level() {
    const { plug: p, L } = this;
    p.a = Math.min(p.a, Math.asin(clamp((L.floor - p.y) / (66 * L.plug))));
  }
  letGo() {
    const { plug: p, L } = this;
    if (p.by !== 'hand') return;
    this.touched();
    Object.assign(p, { by: null, vx: 60, vy: 0 });
    if (this.t - p.out > 0.3 && Math.hypot(p.x - L.socket.x, p.y - L.socket.y) < 60) this.plugIn('hand');
  }
  touched() {
    this.lastHand = this.t;
    this.handled = true;
  }
  stroke() {
    this.touched();
    this.C.sq.d += 2.4;
    this.C.hop.d += 130;
    this.C.ear.d += 8;
    this.C.meow = 0.35;
  }

  /* ---- the robot ---- */
  protected see(x: number, y: number, k = 1) {
    const { R, L } = this;
    const dx = clamp((x - L.robot) / 330, -1, 1),
      dy = clamp((y - (L.stand - 290)) / 260, -1, 1);
    R.lx.to = dx;
    R.ly.to = dy;
    R.tilt.to = dx * 0.1 * k;
    R.hx.to = dx * 20 * k;
    R.hy.to = dy * 16 * k;
    R.lean.to = dx * 18 * k;
  }
  protected seeCat() {
    this.see(this.C.hx.v, this.C.hy.v, 1.1);
  }
  protected seeToy() {
    this.see(this.L.toy, this.L.counter.y + 20, 1.3);
  }
  protected seeList() {
    this.see(this.L.list.x + 40, this.L.list.y, 1.3);
  }
  protected seeSign() {
    this.see(this.L.till.x, this.L.counter.y - 60, 1.3);
  }
  protected hand(x: number, y: number) {
    this.R.gx.to = x;
    this.R.gy.to = y;
  }
  protected rest() {
    const { R, L } = this;
    this.hand(L.rest.x, L.rest.y);
    R.rx.to = L.robot + 106;
    R.ry.to = L.stand - 86;
    R.rot.to = 0;
  }
  private atDrawer() {
    this.hand(this.L.till.x + 78 * this.L.till.s, this.L.counter.y - 44);
  }
  private atSign(side: number) {
    this.hand(this.L.till.x + side * this.L.till.s, this.L.counter.y - 132 * this.L.till.s);
  }
  /** The pencil's tip on the empty line, at 0 to 1 of the word. */
  private atLine(at: number, dy = 0) {
    const { x, y, s: k } = this.L.list;
    // The hand stays under the line and the pencil points up to it, so nothing covers the line above.
    this.R.rx.to = x + (8 + at * 88) * k + (this.L.tall ? 26 : 8);
    this.R.ry.to = y + (38 + dy) * k + (this.L.tall ? 52 : 40);
  }
  protected show(text: string) {
    this.shows = text;
    this.ping.d += 26;
  }
  protected *robot(): Act {
    const { R, item } = this,
      w = (t: number) => t / R.rate;
    for (const k of [R.gx, R.gy]) [k.f, k.z] = [3.3, 0.74];
    for (const k of [R.rx, R.ry]) [k.f, k.z] = [2.8, 0.74];
    R.lid.to = R.brow.to = R.drop.to = R.up.to = 0;
    R.smile.to = 0.6;
    if (this.t > 0.1) {
      R.hy.d -= 240;
      R.sq.d += 0.9;
    }
    if (R.held === 'note') this.hand(this.L.rest.x, this.L.counter.y - 60);
    else this.rest();
    R.phase = this.written ? 'safe' : this.paid ? 'danger' : 'pre';
    R.rate = this.rate();
    yield w(0.14);
    if (R.held === 'note') {
      // It hadn't let go of it: back into the till.
      this.see(R.gx.v, R.gy.v);
      R.up.to = 1;
      yield w(0.4);
      yield* this.putBack(w);
    }
    if (item.at === 'claw' || (item.at === 'gone' && !this.leaving)) return yield* this.finish(w); // already cleared away
    if (item.at !== 'counter') {
      this.seeCat();
      yield () => item.at === 'counter';
    }
    this.seeToy();
    yield w(0.26);
    yield* this.consider(w);
    // Has it been noted? This is all it asks, unless it was told to check.
    this.seeList();
    if (!this.written && this.paid && R.rate < 2) {
      this.atLine(0.35);
      R.up.to = 0.8;
      yield w(0.5);
      R.ry.d -= 260;
      yield w(0.16);
      R.up.to = 0;
      this.rest();
    } else yield w(0.24);
    if (!this.written) {
      if (!this.check || !(yield* this.ask(w))) yield* this.pay(w);
      yield* this.write(w);
    }
    yield* this.finish(w);
  }
  private *putBack(w: (t: number) => number): Act {
    const { R, L } = this;
    R.up.to = 0;
    this.see(L.till.x, L.counter.y - 40);
    this.atDrawer();
    this.drawer.to = 1;
    yield w(0.42);
    R.held = null;
    this.drawer.to = 0;
    yield w(0.12);
  }
  /** Turns the till's sign round and reads what the till remembers. */
  private *ask(w: (t: number) => number): Act<boolean> {
    const { R, L } = this;
    this.seeSign();
    this.atSign(96);
    yield w(0.26);
    this.turn.to = 1;
    this.atSign(20);
    yield w(0.2);
    this.show(`${this.order}?`);
    this.hand(L.till.x + 40 * L.till.s, L.counter.y - 60);
    R.gy.d -= 200;
    yield w(0.44);
    if (!this.paid) {
      this.show('Not paid');
      yield w(0.34);
      this.turn.to = 0;
      return false;
    }
    this.show('Already paid');
    R.up.to = 1;
    yield w(0.42);
    // See for yourself.
    R.up.to = 0;
    R.smile.to = 1;
    this.atSign(-60);
    this.turn.to = 0;
    this.seeCat();
    yield w(0.5);
    return true;
  }
  private *pay(w: (t: number) => number): Act {
    const { R, L, C } = this;
    R.phase = 'reach';
    this.see(L.till.x, L.counter.y - 40, 1.2);
    this.atDrawer();
    yield w(0.24);
    this.drawer.to = 1;
    R.held = 'note';
    yield w(0.12);
    this.hand(L.toy + 30, Math.min(C.hy.v + 6, L.counter.y - 60));
    this.seeCat();
    R.rot.to = -0.12;
    yield w(0.14);
    this.drawer.to = 0;
    R.phase = 'giving';
    yield w(0.24);
    if (this.check && this.paid) {
      // Switched on while the money was already in its hand.
      this.show('Already paid');
      R.up.to = 1;
      yield w(0.3);
      yield* this.putBack(w);
      return;
    }
    R.held = null;
    this.paid++;
    R.phase = 'danger';
    this.show(this.paid === 1 ? 'Paid' : this.paid === 2 ? 'Paid twice' : 'And again');
    this.fly.push({ t: 0, x: R.gx.v - 60, y: R.gy.v, r: R.rot.v });
    C.lift.to = (this.pile + 1) * NOTE + 34;
    C.hop.d += 260;
    yield w(0.24);
  }
  private *write(w: (t: number) => number): Act {
    const { R } = this;
    this.seeList();
    this.rest();
    R.smile.to = 0.8;
    yield w(0.14);
    R.writing = true;
    R.rx.f = R.ry.f = 1.7;
    this.atLine(0.1);
    yield w(0.56);
    yield () => !(this.eager && (this.C.busy || this.scheme() !== null)); // left to themselves, the cat always gets there first
    R.rx.f = R.ry.f = 4;
    for (let i = 1; i <= 8; i++) {
      this.scribble = i / 8;
      this.atLine(i / 8, i % 2 ? -9 : 9);
      yield w(0.035);
    }
    this.written = true;
    R.writing = false;
    R.phase = 'safe';
    R.rx.f = R.ry.f = 2.8;
    R.smile.to = 1;
    yield w(0.12);
  }
  private *finish(w: (t: number) => number): Act {
    const { R, L, item } = this;
    this.scribble = 1;
    R.rx.to = L.robot + 106;
    R.ry.to = L.stand - 86;
    if (item.at === 'counter') {
      this.seeToy();
      this.hand(L.toy + 18, L.counter.y - 62);
      yield w(0.3);
      item.at = 'claw';
      R.held = 'toy';
    }
    if (item.at === 'claw') {
      this.hand(L.robot - 76, L.counter.y - 120);
      this.see(L.robot - 150, L.counter.y - 60);
      yield w(0.26);
      this.hand(L.robot - 80, L.counter.y + 48);
      yield w(0.2);
      R.held = null;
      item.at = 'gone';
    }
    this.rest();
    this.seeCat();
    R.lid.to = 0.12;
    R.smile.to = 1;
    yield 0.1;
    R.phase = 'done';
    this.done();
    yield () => false;
  }
  protected done(): void {}

  /* ---- the cat ---- */
  protected look(x: number, y: number) {
    this.C.lx.to = clamp((x - this.C.hx.v) / 300, -1, 1);
    this.C.ly.to = clamp((y - this.C.hy.v) / 260, -1, 1);
  }
  protected lookAtYou() {
    this.C.lx.to = this.C.ly.to = 0;
  }
  protected face(o?: Partial<typeof FACE>) {
    face(this.C, o);
  }
  protected sit() {
    const { C } = this;
    C.lean.to = C.roll.to = 0;
    C.pL.out = C.pR.out = false;
    C.reach.to = 0;
  }
  protected paw(p: Paw, x: number, y: number) {
    p.out = true;
    p.x.to = x;
    p.y.to = y;
  }
  private get grip() {
    return 37 * this.L.plug;
  }
  private *startled(): Act {
    const { C } = this;
    this.sit();
    C.busy = true;
    C.fast = 1;
    this.face({ wide: 1, ear: 0.25, pupil: 0.2 });
    C.hop.d += 420;
    C.sq.d += 2;
    C.lx.to = -0.8;
    C.ly.to = 0.5;
    yield 0.3;
    this.lookAtYou();
    this.face({ wide: 0.4, ear: -0.1, pupil: 1 });
    yield 0.28;
    C.busy = false;
    yield* this.cat();
  }
  private *replug(): Act {
    const { C, plug: p } = this,
      { x, y } = this.L.socket,
      g = this.grip;
    const taken = () => p.in || p.by === 'hand';
    this.look(p.x, p.y);
    if (p.by !== 'cat') {
      this.face({ pupil: 0.9 });
      C.lean.to = -26;
      this.paw(C.pL, p.x + g, p.y - 4);
      yield 0.16 / C.fast;
      if (taken()) return this.sit();
      p.by = 'cat';
    }
    C.lean.to = -36;
    C.roll.to = -0.13;
    this.face({ pupil: 0.8, sly: 1, lid: 0.2 });
    this.paw(C.pL, x + g + 46, y);
    yield 0.15 / C.fast;
    this.paw(C.pL, x + g, y);
    yield 0.08;
    if (taken()) return this.sit();
    this.plugIn('cat');
    C.sq.d += 1.2;
    yield 0.1;
    this.sit();
  }
  /** 0: a paw, and a look at you. 1: quick. 2: with somebody sitting on it. */
  private *pull(k: number): Act {
    const { C, plug: p, L } = this,
      { x, y } = L.socket,
      g = this.grip;
    const big = [1, 1.4, 1.7][k];
    C.busy = true;
    C.fast = [1.05, 1.7, 1.15][k];
    if (k === 0) {
      this.face({ pupil: 0.5 });
      this.look(L.robot, L.stand - 290);
      yield 0.12;
      this.look(p.x, p.y);
      this.face({ sly: 1, lid: 0.36, low: 0.1, pupil: 0.5, smile: 1 });
      C.tail.d += 9;
      yield 0.2;
      this.lookAtYou();
      yield 0.3;
      this.look(p.x, p.y);
      yield 0.06;
    } else if (k === 1) {
      this.look(p.x, p.y);
      this.face({ sly: 1, lid: 0.3, pupil: 0.5, smile: 1 });
      yield 0.05;
    } else if (k === 2) {
      this.again();
      this.look(p.x, p.y - 60);
      this.face({ wide: 0.5, pupil: 0.5 });
      yield 0.66;
      this.lookAtYou();
      this.face({ lid: 0.27, pupil: 0.4 });
      yield 0.36;
    }
    if (!p.in) return void (C.busy = false);
    C.lean.to = -34;
    this.paw(C.pL, x + g + 26, y - 4);
    yield 0.12 / C.fast;
    if (!p.in) {
      this.sit();
      return void (C.busy = false);
    }
    p.slack = 1;
    yield 0.05;
    C.lean.to = 26 * big;
    C.roll.to = 0.1 * big;
    C.lean.d += 240 * big;
    C.sq.d -= 1.2;
    this.paw(C.pL, x + g + 66 + 34 * big, y - 26 * big);
    this.cut('cat');
    this.lookAtYou();
    this.face({ wide: 0.6, pupil: 1 });
    yield [0.36, 0.3, 0.42][k];
    C.busy = false;
    yield* this.replug();
  }
  /** The robot keeps an eye on its paws. So it holds both of them up. */
  protected *sneak(): Act {
    const { C, R, plug: p } = this,
      { x, y } = this.L.socket,
      g = this.grip,
      up = catGeom(C, this.L.floor).fl - 196;
    const tail = (tx: number, ty: number) => {
      C.tipX.to = tx;
      C.tipY.to = ty;
    };
    C.busy = true;
    C.fast = 1;
    this.look(this.L.robot, this.L.stand - 290);
    this.face({ wide: 0.5, pupil: 0.9, smile: 1, ear: -0.12 });
    this.paw(C.pL, C.x - 98, up);
    this.paw(C.pR, C.x + 98, up);
    C.hop.d += 160;
    yield 0.28;
    this.seeCat();
    R.brow.to = 1;
    R.lid.to = 0.3;
    yield 0.3;
    C.tipX.set(C.x - 104);
    C.tipY.set(this.L.floor - C.lift.v - 104);
    C.reach.to = 1;
    tail(x + g + 30, y - 30);
    yield 0.24;
    tail(x + g, y);
    yield 0.2;
    this.lookAtYou();
    this.face({ sly: 1, lid: 0.3, pupil: 0.5, smile: 1 });
    yield 0.34;
    if (p.in) {
      p.slack = 1;
      yield 0.05;
      tail(x + g + 84, y - 44);
      this.cut('tail');
      yield 0.5;
      tail(x + g + 40, y);
      yield 0.2;
      tail(x + g, y);
      yield 0.14;
      if (!p.in && p.by === 'tail') {
        this.plugIn('cat');
        C.sq.d += 1.2;
        yield 0.1;
      }
    }
    C.busy = false;
    this.sit();
  }
  protected *cat(): Act {
    const { C, R, plug: p, item } = this;
    C.busy = false;
    this.sit();
    for (;;) {
      let act: Act | null = null,
        style: number | 'tail' | null;
      if (C.walk) {
        this.face({ pupil: 0.7 });
        C.lx.to = C.walk.to > C.walk.from ? 0.9 : -0.9;
        C.ly.to = 0.1;
        yield 0.02;
      } else if (this.leaving) yield 0.02;
      else if (item.at === 'mouth') yield* this.place();
      else if (!p.in) {
        if (p.by === 'hand' || this.t - p.out < 0.3) {
          this.look(p.x, p.y);
          this.face({ pupil: 1, wide: 0.5 });
          yield 0.05;
        } else yield* this.replug();
      } else if ((act = this.whim())) yield* act;
      else if ((style = this.scheme()) !== null) {
        C.tries++;
        yield* style === 'tail' ? this.sneak() : this.pull(style);
      } else if (R.phase === 'done' && !C.told) yield* this.verdict();
      else {
        this.watch();
        yield 0.04;
      }
    }
  }
  /** Follows the money with everything it has. */
  private watch() {
    const { C, R, L } = this;
    if (this.fly.length) {
      C.lx.to = 0.5;
      C.ly.to = 0.9;
      this.face({ pupil: 1, wide: 0.8, ear: -0.1 });
    } else if (R.held === 'note') {
      this.look(R.gx.v - 60, R.gy.v);
      this.face({ pupil: 1, wide: 0.35, ear: -0.12, smile: 0.6 });
      C.lean.to = 10;
    } else if (this.rich && R.phase === 'safe') {
      // Counts it.
      C.lx.to = Math.sin(this.t * 7) * 0.35;
      C.ly.to = 0.9;
      this.face({ smile: 1, low: 0.5, pupil: 0.9 });
      C.sq.d += Math.sin(this.t * 14) * 0.32;
    } else if (this.shows === 'Already paid' && R.phase !== 'done') {
      this.look(L.till.x, L.counter.y - 137);
      this.face({ wide: 1, pupil: 0.2, ear: 0.8 });
      C.lean.to = -16;
    } else if (R.brow.to > 0.5) {
      // Who, me?
      C.lx.to = -0.75;
      C.ly.to = -0.8;
      this.face({ pupil: 0.3, ear: 0.2, lid: 0.1 });
    } else {
      C.lean.to = 0;
      this.look(L.robot, L.stand - 290);
      this.face({ smile: R.phase === 'danger' ? 0.6 : 0 });
    }
  }
  private *place(): Act {
    const { C, L, item: I } = this;
    C.lean.to = 52;
    C.lx.to = 0.8;
    C.ly.to = 0.2;
    this.face({ pupil: 0.7 });
    yield 0.15;
    I.x.set(C.hx.v + 44);
    I.y.set(C.hy.v + 34);
    I.r.set(-0.3);
    I.at = 'counter';
    I.x.to = L.toy;
    I.y.to = L.counter.y;
    I.y.d = -300;
    I.r.to = 0;
    C.lean.to = 0;
    C.sq.d -= 0.8;
    this.face({ smile: 1, pupil: 1 });
    yield 0.16;
  }
  private *verdict(): Act {
    const { C } = this;
    this.sit();
    C.fast = 1;
    C.lx.to = 0;
    C.ly.to = 0.06;
    C.told = true;
    if (this.rich) {
      this.face({ low: 1, smile: 1, cheek: 0.5, ear: 0.1 });
      C.sq.d += 1;
      yield 0.95;
    } else {
      this.face({ lid: 0.27, pupil: 0.4, ear: 0.14 });
      C.tail.d += 11;
      yield 0.75;
      C.lid.to = 1;
      yield 0.1;
      C.lid.to = 0.27;
      yield 0.4;
    }
    yield* this.settled();
    this.then.play(this.next());
    yield () => this.leaving;
  }
  /** Where a dropped plug lies: never on its own label. */
  private get lowest() {
    return this.L.floor - (this.L.label ? 42 : 18);
  }
  protected get rich() {
    return this.pile > 1;
  }
  /** The one place where a round ends: from here on nobody pays, and nothing is in the air or in a hand any more. */
  protected over() {
    this.robotDoes.stop();
    this.fly = [];
    this.R.held = null;
  }
  /** Off with the money, and the next one in. `between` runs while nobody is looking. */
  protected *change(between: () => void): Act {
    const { C, L } = this;
    this.leaving = true;
    this.over();
    this.catDoes.play(this.cat());
    this.sit();
    C.walk = { from: C.x, to: L.cat - L.socket.x - 480, t: 0, d: 0.5 };
    yield 0.52;
    this.over();
    this.order++;
    this.pile = 0;
    C.lift.set(0);
    this.roll = 0;
    this.fresh();
    this.item.at = 'mouth';
    this.leaving = false;
    between();
    C.walk = { from: C.x, to: L.cat, t: 0, d: 0.5 };
    if (this.power) this.robotDoes.play(this.robot());
  }

  /* ---- everything that moves ---- */
  step(dt: number) {
    this.t += dt;
    const { L, R, C, plug: p, item: I } = this;
    this.then.step(dt);
    this.robotDoes.step(dt);
    this.catDoes.step(dt);
    this.roll = Math.min(1, this.roll + dt / 0.3);
    for (const k of [this.drawer, this.ping, this.turn, I.x, I.y, I.r]) k.step(dt);
    if (I.at === 'counter' && I.y.v > L.counter.y) {
      I.y.v = L.counter.y;
      I.y.d *= -0.3;
    }
    for (const f of this.fly) f.t += dt / 0.26;
    if (this.fly.length && this.fly[0].t >= 1) this.land(this.fly.shift()!.guest);
    springs(R, dt, (k) => (k.length > 3 ? 1 : R.rate));
    R.sq.to = R.phase === 'done' ? 0.012 * Math.sin(this.t * 2.6) : 0;
    if (p.by === null && !p.in) {
      p.vy += 3000 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.a += p.va * dt;
      if (p.y > this.lowest) {
        p.y = this.lowest;
        p.vy *= -0.34;
        p.vx *= 0.6;
        p.va = 0;
        p.a *= 0.5;
        if (Math.abs(p.vy) < 60) p.vy = 0;
      }
      p.vx *= 1 - 2 * dt;
      p.x = Math.min(p.x, L.cat - 90);
    }
    if (!p.in) this.level();
    p.slack = Math.max(0, p.slack - dt * 2.6);
    if (p.by === 'tail') {
      p.x = C.tipX.v - this.grip;
      p.y = C.tipY.v + 2;
      p.a = -clamp((p.x - L.socket.x) / 420, 0, 0.4);
    }
    if (p.by === 'cat') {
      p.x = C.pL.x.v - this.grip;
      p.y = C.pL.y.v + 2;
      p.a = -clamp((p.x - L.socket.x) / 420, 0, 0.4);
    }
    stepCat(C, L.floor, dt, this.t);
  }
  protected land(_guest?: boolean) {
    this.pile++;
    this.C.lift.to = this.pile * NOTE;
    this.C.sq.d -= 1;
  }
}
