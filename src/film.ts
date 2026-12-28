// The film at the top of the page: one round after the other, each going differently. A hand on anything takes
// over at once, and after a few quiet seconds the film goes on.
import { type Act, Counter, type Layout, NOTE, Spring } from './counter.ts';

export const ROUNDS = ['trick', 'tail', 'check', 'queue'] as const;
type Round = (typeof ROUNDS)[number] | 'free';

/** Somebody else in the queue: a real one. */
export type Guest = ReturnType<typeof makeGuest>;
const makeGuest = (L: Layout) => ({
  x: new Spring(L.next - 420, 1.5, 0.85),
  y: new Spring(L.floor, 5, 0.7),
  hop: new Spring(0, 4, 0.45),
  rot: new Spring(0, 3.5, 0.35),
  fear: new Spring(0, 7, 0.5),
  lx: new Spring(0.9, 6, 0.7),
  smile: new Spring(0, 5, 0.7),
  pile: 0,
  on: false,
  guards: false,
});

export class Film extends Counter {
  round: Round = ROUNDS[0];
  private n = 0;
  guest: Guest | null = null;
  private guestDoes: Act | null = null;
  private guestWaits: number | (() => boolean) = 0;
  private flipped = false;
  /** What the headline says: that it checks first. It waits for the switch and for the money that no longer fits it. */
  rule = false;
  /** Banknotes on their way out, shoved off by the cat. */
  swept: { n: number; x: number; v: number } | null = null;
  /** The switch has been seen to help: a plug came out, and it paid only once. Not before that does the cat turn it off. */
  private proved = false;
  /** How the last round ended, once the robot has noted it. */
  last: { paid: number; notes: number; crashes: number; hand: boolean } | null = null;

  constructor(L: Layout) {
    super(L, 1045);
    this.begin();
  }
  get alone() {
    return this.t - this.lastHand > 6;
  }
  private get proving() {
    return this.check && !this.proved && this.t - this.lastHand > 1.2;
  }
  /** Nobody's hand is on it, or the cat can't wait to try the switch. */
  protected get eager() {
    return this.alone || this.proving;
  }
  protected rate() {
    if (!this.alone) return 1.12;
    return this.round === 'check' ? 1.2 : 1.12;
  }
  setCheck(on: boolean, by: 'cat' | 'robot' | 'hand') {
    if (by === 'hand') {
      this.touched();
      this.proved = false;
    }
    this.check = on;
    this.keepToTheRule(0);
  }
  protected over() {
    super.over();
    this.swept = null;
  }
  /** More crashes in one round than the real runs had. */
  get beyond() {
    return this.events > 1 && !this.leaving;
  }
  /** All but one: whoever checks first pays once, and the cat sits on what the headline says. */
  private sweep() {
    const { C } = this;
    this.swept = { n: this.pile - 1, x: 0, v: 0 };
    this.pile = 1;
    C.lift.to = NOTE;
    C.hop.d += 240;
    C.tail.d -= 14;
    if (this.shows === 'Paid twice' || this.shows === 'And again') this.shows = '';
  }
  private keepToTheRule(dt: number) {
    const s = this.swept, flying = this.fly.some((f) => !f.guest);
    if (s && (s.x += (s.v += 6500 * dt) * dt) > 620) this.swept = null;
    if (this.check && this.pile > 1 && !flying && !s) this.sweep();
    if (!this.check) this.rule = false;
    else if (this.pile <= 1 && !flying && !this.swept) this.rule = true;
  }
  protected scheme(): number | 'tail' | null {
    const { C, R } = this;
    if (!this.eager || !this.power || this.item.at !== 'counter') return null;
    const paid = R.phase === 'danger' && R.writing && !this.fly.length;
    if (!paid) return null;
    if (this.proving) return C.tries + this.events < 1 ? 1 : null;
    if (this.round === 'tail') return C.tries < 1 ? 'tail' : null;
    if (this.round === 'check') return C.tries < 1 ? 1 : null;
    if (this.round === 'free') return C.tries + this.events < 1 ? 1 : null;
    return C.tries < 1 ? (this.round === 'queue' ? 2 : 0) : null;
  }
  /** The switch is on, and that is bad for business. */
  protected whim() {
    if (!this.alone || !this.check || !this.proved || this.round === 'check' || this.R.phase !== 'pre' || this.flipped) return null;
    this.flipped = true;
    return this.flipOff();
  }
  private *flipOff(): Act {
    const { C } = this,
      [x, y] = this.L.press[0];
    C.busy = true;
    this.lookAtYou();
    this.face({ sly: 1, lid: 0.36, pupil: 0.5, smile: 1 });
    yield 0.4;
    this.look(x, y);
    C.lean.to = 60;
    this.paw(C.pR, x + 6, y - 6);
    yield 0.22;
    this.setCheck(false, 'cat');
    yield 0.12;
    this.sit();
    C.lx.to = -0.6;
    C.ly.to = -0.8;
    this.face({ pupil: 0.5 });
    yield 0.3;
    C.busy = false;
  }
  protected *consider(): Act {
    if (!this.alone) return;
    if (this.check && this.proved && this.round !== 'check' && !this.paid) {
      yield () => this.flipped || !this.alone;
      this.seeToy();
    }
    if (this.round === 'check' && !this.check && !this.paid) yield* this.decide();
    if (this.round === 'tail' && !this.paid) {
      // Once bitten: it keeps an eye on that cat.
      this.seeCat();
      this.R.brow.to = 1;
      this.R.lid.to = 0.3;
      yield 0.6;
      this.R.brow.to = this.R.lid.to = 0;
    }
  }
  /** You see it think, and then it throws the switch itself. */
  private *decide(): Act {
    const { R } = this,
      [x, y] = this.L.press[0];
    this.seeCat();
    R.up.to = 1;
    yield 0.32;
    R.up.to = 0;
    this.see(this.C.x, this.L.floor - 30, 1.4);
    yield 0.24;
    this.seeCat();
    R.brow.to = 1;
    R.lid.to = 0.32;
    R.smile.to = 0;
    yield 0.3;
    this.see(x, y, 1.4);
    this.hand(x + 30, y - 34);
    yield 0.3;
    R.gy.d += 500;
    this.setCheck(true, 'robot');
    yield 0.16;
    this.rest();
  }
  protected done() {
    if (this.shows === 'Already paid') this.proved = true;
    this.last = { paid: this.paid, notes: this.pile, crashes: this.events, hand: this.handled };
  }
  protected *settled(): Act {
    const { C, L } = this;
    if (!this.guest || !this.rich || this.pile < 2) return;
    // Hush money.
    this.sit();
    this.face({ pupil: 0.5 });
    C.lx.to = -0.8;
    C.ly.to = 0.7;
    yield 0.3;
    this.pile--;
    C.lift.to = this.pile * NOTE;
    C.hop.d += 260;
    this.fly.push({ t: 0, x: C.x - 40, y: L.floor - 40, r: 0, guest: true });
    yield 0.5;
    this.lookAtYou();
    this.face({ sly: 1, lid: 0.3, smile: 1, pupil: 0.5 });
    yield 0.85;
  }
  protected land(guest?: boolean) {
    if (!guest) super.land();
    else if (this.guest) this.guest.pile++;
  }
  protected *next(): Act {
    if (this.guest) this.guest.x.to = -300;
    yield* this.change(() => {
      this.flipped = false;
      this.round = this.alone ? ROUNDS[(this.n = (this.n + 1) % ROUNDS.length)] : 'free';
      this.guest = null;
      if (this.round !== 'queue') return;
      this.guest = makeGuest(this.L);
      this.guest.x.to = this.L.next;
      this.guestDoes = this.queue(this.guest);
      this.guestWaits = 0;
    });
  }
  protected again() {
    if (this.guest) this.guest.guards = true;
  }
  private *queue(M: Guest): Act {
    yield () => M.x.v > this.L.next - 14;
    M.lx.to = 0.8;
    yield () => this.item.at === 'counter';
    yield 0.1;
    M.fear.to = 1; // that is a relative
    M.hop.d += 640;
    yield 0.75;
    M.fear.to = 0.35;
    yield () => M.guards;
    M.fear.to = 0;
    M.hop.d += 560;
    M.on = true;
    yield 0.3;
    for (let i = 0; i < 5; i++) {
      M.lx.to = i % 2 ? -0.9 : 0.9;
      yield 0.11;
    }
    M.lx.to = 0.8;
    yield () => !this.plug.in;
    M.fear.to = 1;
    yield () => this.plug.in;
    M.on = false;
    M.hop.d += 500;
    M.rot.d += 16;
    yield 0.35;
    M.fear.to = 0.2;
    M.smile.to = -1;
    yield () => M.pile > 0;
    M.hop.d += 220;
    M.smile.to = -0.2;
    M.fear.to = 0.3;
    yield 0.3;
    M.lx.to = 0;
    yield 0.35;
    M.fear.to = 0;
    M.smile.to = 1;
  }
  step(dt: number) {
    super.step(dt);
    this.keepToTheRule(dt);
    const M = this.guest,
      { L, plug: p } = this;
    if (!M) return;
    if (typeof this.guestWaits === 'number') this.guestWaits -= dt;
    while (this.guestDoes && (typeof this.guestWaits === 'number' ? this.guestWaits <= 0 : this.guestWaits())) {
      const r = this.guestDoes.next();
      if (r.done) this.guestDoes = null;
      else this.guestWaits = r.value;
    }
    if (M.on) {
      M.x.f = M.y.f = p.in ? 4 : 9;
      M.x.to = p.x + 26 * L.plug;
      M.y.to = p.y - 27 * L.plug;
      M.rot.to = p.in ? 0 : -0.25 + 0.2 * Math.sin(this.t * 40);
    } else {
      M.x.f = 1.5;
      M.y.f = 5;
      M.y.to = L.floor;
      M.rot.to = 0;
      if (!this.leaving && M.x.v > L.next - 14) M.x.to = L.next;
    }
    for (const v of Object.values(M)) if (v instanceof Spring) v.step(dt);
    if (Math.abs(M.x.d) > 60 && !M.on) M.hop.v = Math.max(M.hop.v, Math.abs(Math.sin(this.t * 17)) * 14);
    if (M.hop.v < 0) M.hop.v = M.hop.d = 0;
  }
}
