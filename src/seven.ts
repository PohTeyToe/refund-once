// The seven that were really crashed, one at a time behind the same counter. A round is one of the measured runs:
// one pulled plug, or the same toy handed in a second time. Alone, they take turns; a hand stops that.
import { type Act, type Check, Counter, type Layout, type Point, TALL, WIDE } from './counter.ts';

export const WIDE_SEVEN: Layout = {
  ...WIDE,
  top: 138,
  win: null,
  press: [
    [710, 634], [850, 634], [1040, 634],
  ],
};
export const TALL_SEVEN: Layout = {
  ...TALL,
  top: 150,
  bottom: 1066,
  win: null,
  counter: { ...TALL.counter, bottom: 1072 },
  press: [
    [345, 862],
    [345, 932],
    [345, 1002],
  ],
};
export const CHECKS: Check[] = ['nothing', 'job', 'order'];

/** Each takes one turn, and together they show every way it can go. */
const TURNS: { check: Check; event: 'plug' | 'again' }[] = [
  { check: 'nothing', event: 'plug' },
  { check: 'nothing', event: 'again' },
  { check: 'job', event: 'plug' },
  { check: 'job', event: 'again' },
  { check: 'job', event: 'again' },
  { check: 'order', event: 'plug' },
  { check: 'order', event: 'again' },
];
export type Result = { tool: number; check: Check; point: Point | 'many' | 'cannot'; paid: number; hand: boolean };

export class Seven extends Counter {
  tool = 0;
  /** The one on its way in. */
  coming = 0;
  /** What is written on its apron. */
  name: string;
  last: Result | null = null;
  private wants: 'plug' | 'again' | null = 'plug';
  private readonly names: string[];
  private readonly lacks: (tool: number, check: Check) => boolean;

  constructor(L: Layout, names: string[], lacks: (tool: number, check: Check) => boolean) {
    super(L, 2001);
    this.names = names;
    this.name = names[0];
    this.lacks = lacks;
    this.begin();
  }
  get alone() {
    return this.t - this.lastHand > 9;
  }
  get cannot() {
    return this.lacks(this.tool, this.check);
  }
  protected rate() {
    return 1.2;
  }
  lines(): [string, number][] {
    return [this.job > 1 ? [`Job ${this.job - 1}`, 1] : ['', 0], [`Job ${this.job}`, this.scribble]];
  }

  /* ---- what a hand can choose ---- */
  choose(tool: number) {
    this.touched();
    this.restart(tool);
  }
  setCheck(check: Check) {
    this.touched();
    this.check = check;
    this.restart(this.tool);
  }
  /** Back with the very same toy. */
  bringBack() {
    this.touched();
    this.C.meow = 0.35;
    this.C.hop.d += 130;
    if (this.events || this.cannot) this.restart(this.tool);
    this.wants = 'again';
  }
  private restart(tool: number) {
    this.coming = tool;
    this.plugIn('hand');
    this.wants = null;
    this.then.play(this.next(tool));
  }

  protected scheme() {
    const { R } = this;
    if (!this.alone || !this.power || this.item.at !== 'counter' || this.wants === 'again' || this.events) return null;
    return R.phase === 'danger' && R.writing && !this.fly.length ? 0 : null;
  }
  protected whim() {
    return this.R.phase === 'done' && this.wants === 'again' && !this.events ? this.fish() : null;
  }
  /** Leans over the counter and has the toy back out of the bin. */
  private *fish(): Act {
    const { C, L, item } = this;
    this.wants = null;
    C.busy = true;
    this.look(L.robot, L.stand - 290);
    this.face({ sly: 1, lid: 0.3, pupil: 0.5, smile: 1 });
    this.seeList();
    yield 0.3;
    C.lean.to = 74;
    this.look(L.toy, L.counter.y);
    this.paw(C.pR, L.toy - 10, L.counter.y + 6);
    yield 0.34;
    item.at = 'mouth';
    C.lean.to = 0;
    C.pR.out = false;
    this.lookAtYou();
    this.face({ smile: 1, pupil: 0.9 });
    yield 0.4;
    this.events++;
    this.point = 'DUP';
    // Handed in again is a new job, with a new line on the list.
    this.job++;
    this.slip = 0;
    this.written = false;
    this.scribble = 0;
    this.roll = 0;
    C.busy = false;
    if (this.power) this.robotDoes.play(this.robot());
  }
  protected *consider(w: (t: number) => number): Act {
    const { R, L } = this;
    const turn = TURNS[this.tool].check;
    if (this.alone && this.check !== turn && !this.events) {
      const [x, y] = L.press[CHECKS.indexOf(turn)];
      this.see(x, y, 1.4);
      this.hand(x + 20, y - 30);
      yield w(0.36);
      R.gy.d += 500;
      this.check = turn;
      yield w(0.24);
      this.rest();
      this.seeToy();
      yield w(0.16);
    }
    if (this.cannot) return yield* this.shrug();
    if (this.check !== 'job' || this.slip) return;
    this.hand(L.toy + 40, L.counter.y - 46);
    yield w(0.3);
    this.slip = this.job;
    this.item.y.d -= 120;
    yield w(0.12);
    this.rest();
    yield w(0.16);
  }
  /** It would, but it was never told the job's number. */
  private *shrug(): Act {
    const { R, L } = this;
    this.shows = '';
    this.last = { tool: this.tool, check: this.check, point: 'cannot', paid: 0, hand: this.handled };
    for (let i = 0; ; i++) {
      this.seeToy();
      yield 0.4;
      this.lookOut();
      R.up.to = 1;
      R.smile.to = -0.8;
      R.sq.d += 1;
      this.hand(L.robot - 150, L.stand - 214);
      R.rx.to = L.robot + (L.tall ? 104 : 150);
      R.ry.to = L.stand - 214;
      yield 0.9;
      R.up.to = 0;
      this.rest();
      yield 0.8;
      if (i > 0 && this.alone) this.then.play(this.next());
      if (i > 0) yield () => this.alone;
    }
  }
  private lookOut() {
    this.see(this.L.robot, this.L.stand - 290);
  }
  protected *settled(): Act {
    if (this.point)
      this.last = { tool: this.tool, check: this.check, point: this.events > 1 ? 'many' : this.point, paid: this.paid, hand: this.handled };
    yield this.handled ? 1.4 : 0.9;
  }
  protected *next(tool = this.alone ? (this.tool + 1) % this.names.length : this.tool): Act {
    const { R } = this;
    this.coming = tool;
    if (tool !== this.tool) R.duck.to = 1;
    yield* this.change(() => {
      this.tool = tool;
      this.name = this.names[tool];
      R.duck.to = 0;
      R.sq.d += 1;
      if (this.alone) this.wants = TURNS[tool].event;
    });
  }
}
