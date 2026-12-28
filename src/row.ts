// The seven real ones in a row, a cat beside each. Pick what they ask themselves before they pay, and all seven go through
// the two measured accidents, one after the other: unplugged right after paying, then the same toy again. A cat sits on
// one banknote for every real test in which its robot paid twice.
// Seven moving drawings are too much for a phone, so every pose is drawn once and the browser only slides the pieces.
import { type Ask, ASKS, ending, short } from './answers.ts';
import { clamp, face, type Layout, makeCat, makeRobot, Spring, stepCat, WIDE } from './counter.ts';
import { cat, stack, standing, toy, use } from './draw.ts';
import { ACCIDENTS, type Robot } from './page-data.ts';

const L: Layout = { ...WIDE, W: 340, floor: 552, stand: 520, robot: 236 };
const [MOST, EDGE, CAT, BOTTOM, GROUND, W] = [40, 40, 98, 572, L.floor + 20, L.W];
/** How thick a banknote is, where there is plenty of room and where there isn't. */
const [THICK, THIN] = [7, 4.5];
/** Where the drawing has to begin for a cat on all of them. */
const above = (thick: number) => 224 - MOST * thick;

const ROBOTS = ['fine', 'asks', 'generous', 'shrug', 'off'] as const;
type RobotPose = (typeof ROBOTS)[number];
type CatPose = 'waits' | 'rich' | 'poor' | 'scared' | 'toy' | 'blink';

/** Lets everything on springs come to rest at once. */
const rest = <T extends object>(o: T) => {
  for (const v of Object.values(o)) if (v instanceof Spring) v.set(v.to);
  return o;
};
function robotIn(pose: RobotPose) {
  const R = makeRobot(L), up = pose === 'shrug';
  R.smile.to = { fine: 0.4, asks: 0, generous: 1, shrug: -0.8, off: 0 }[pose];
  R.lx.to = pose === 'asks' ? 0.5 : -0.6;
  R.ly.to = { fine: 0.3, asks: -0.9, generous: -0.3, shrug: 0, off: 0.6 }[pose];
  R.up.to = pose === 'asks' || up ? 1 : 0;
  if (pose === 'off') [R.hx.to, R.hy.to, R.tilt.to, R.lean.to, R.lid.to] = [-22, 38, -0.3, -14, 0.55];
  [R.gx.to, R.gy.to, R.rx.to, R.ry.to] = up ? [150, L.stand - 214, 322, L.stand - 214] : [L.robot - 108, L.stand - 70, L.robot + 104, L.stand - 70];
  return rest(R);
}
function catIn(pose: CatPose) {
  const C = makeCat(CAT, GROUND);
  C.lift.set(20); // off the ground: its shadow stays there
  face(C, {
    waits: { pupil: 0.7 },
    rich: { low: 1, smile: 1, cheek: 0.4, ear: 0.1 },
    poor: { lid: 0.27, pupil: 0.4, ear: 0.14 },
    blink: { lid: 1, ear: 0.14 },
    scared: { wide: 0.6, pupil: 1 },
    toy: { sly: 1, lid: 0.3, pupil: 0.5 },
  }[pose]);
  C.lx.to = pose === 'waits' || pose === 'toy' ? 0.5 : 0;
  stepCat(rest(C), GROUND, 0, 0.6);
  rest(C.pL);
  rest(C.pR);
  return rest(C);
}

type Bay = { spot: HTMLElement; robot: HTMLCanvasElement; money: HTMLCanvasElement; cat: HTMLCanvasElement; visit: HTMLElement; count: ChildNode[]; notes: Spring; hop: Spring; shown: string; beat: number };

/** When each accident begins, how far one robot is behind its neighbour, and what each of them then goes through. */
const [BEGINS, WAVE, HAPPENS, ASKS_ITSELF, TOLD] = [[0.35, 4.6], 0.1, 0.75, 1.35, 2.5];
/** The whole round, with time to read. */
const ROUND = BEGINS[1] + TOLD + 2.5;
/** At rest nobody freezes: something runs along the row this often. */
const RIPPLE = 1.1;

export class Row {
  /** Enough of it in view to be watched. */
  seen = false;
  ask: Ask | null = null;
  /** By themselves, until somebody chooses. */
  touring = true;
  onChange = () => {};
  /** One of the accidents begins, and has ended. */
  onBegin = (_accident: number) => {};
  onEnd = (_accident: number, _byHand: boolean) => {};
  private step_ = -1;
  private t = 0;
  private begun = 0;
  private told = 0;
  private left = 0;
  private k = 0;
  private thick = THIN;
  /** At most this many dots to a pixel, as in stage.ts. */
  finest = 1.5;
  private readonly root: HTMLElement;
  private readonly robots: Robot[];
  private readonly bays: Bay[];
  private readonly poses = new Map<string, HTMLCanvasElement>();

  constructor(root: HTMLElement, robots: Robot[]) {
    this.root = root;
    this.robots = robots;
    const list = root.querySelector('#tools')!;
    this.bays = robots.map((r) => {
      const [robot, money, cat] = ['robot', 'money', 'cat'].map((name) => Object.assign(document.createElement('canvas'), { className: name, ariaHidden: 'true' }));
      const floor = document.createElement('i'), spot = document.createElement('li'), small = document.createElement('small');
      floor.append(money);
      // The number of the visit, held up while that is what they ask about. One of them never gets to know it.
      const visit = Object.assign(document.createElement('b'), { ariaHidden: 'true', className: ending(r, 'key', 'K2') ? '' : 'none' });
      // Two of its words go where there is no room for them.
      const word = (className: string) => Object.assign(document.createElement('span'), { className });
      const count = [document.createTextNode('\u00a0'), word('wide'), word('phone'), document.createTextNode('')];
      small.append(...count);
      spot.append(robot, floor, visit, cat, Object.assign(document.createElement('span'), { className: 'name', textContent: short(r.name) }), small);
      list.append(spot);
      const bay = { spot, robot, money, cat, visit, count, notes: new Spring(0, 1.5, 0.75), hop: new Spring(0, 3.2, 0.5), shown: '', beat: 0 };
      spot.addEventListener('pointerdown', () => (bay.hop.d += 700));
      return bay;
    });
  }
  /** Tests that paid twice and all tests, up to and with this accident. Null: it can't ask that. */
  private sum(i: number, accident: number): [number, number] | null {
    const its = ACCIDENTS.slice(0, accident + 1).map((a) => ending(this.robots[i], this.ask!, a));
    return its.every(Boolean) ? [its.reduce((n, e) => n + e![0], 0), its.reduce((n, e) => n + e![2], 0)] : null;
  }
  /** Which accident this one is in, and for how long. */
  private at(i: number): [accident: number, since: number] {
    const t = this.t - i * WAVE, accident = t < BEGINS[0] ? -1 : t < BEGINS[1] ? 0 : 1;
    return [accident, accident < 0 ? 0 : t - BEGINS[accident]];
  }
  choose(ask: Ask, byHand: boolean, calm = false) {
    if (byHand) this.touring = false;
    this.ask = ask;
    this.root.dataset.asks = ask;
    this.t = calm ? ROUND : 0;
    this.begun = this.told = 0;
    this.bays.forEach((b, i) => {
      // The old money is gone at once, and whoever sat on it comes down.
      b.hop.v += b.notes.v * this.thick;
      b.notes.set(0);
      this.say(b, '\u00a0');
      b.visit.textContent = b.visit.className ? '?' : calm ? '2' : '1';
      if (!calm) return;
      b.hop.set(0);
      b.notes.set(this.sum(i, 1)?.[0] ?? 0);
    });
    this.onChange();
    this.tell();
    this.draw(calm);
  }
  /** Everybody who listens hears what has begun and what is over by now. */
  private tell() {
    while (this.begun < 2 && this.t >= BEGINS[this.begun]) this.onBegin(this.begun++);
    while (this.told < 2 && this.t >= BEGINS[this.told] + TOLD) this.onEnd(this.told++, !this.touring);
  }
  private say(b: Bay, ...words: [string, string?, string?, string?]) {
    b.count.forEach((e, i) => {
      if (e.textContent !== (words[i] ?? '')) e.textContent = words[i] ?? '';
    });
  }
  step(dt: number) {
    this.left += Math.min(dt, 0.05);
    for (; this.left >= 1 / 120; this.left -= 1 / 120) this.tick(1 / 120);
    this.draw();
  }
  private tick(dt: number) {
    this.t += dt;
    if (!this.ask) {
      if (this.t > 0.6) this.next();
      return;
    }
    this.bays.forEach((b, i) => {
      const [accident, since] = this.at(i), was = since - dt;
      if (accident >= 0 && was < 0) {
        b.hop.d += 700;
        if (accident === 1 && !b.visit.className) {
          b.visit.textContent = '2';
          const k = this.k;
          b.visit.animate([{ transform: `translateY(${-190 * k}px) rotate(-24deg) scale(1.4)` }, { transform: 'none' }], { duration: 500, easing: 'cubic-bezier(0.3, 1.5, 0.6, 1)' });
        }
      }
      if (since > ASKS_ITSELF) b.notes.to = this.sum(i, accident)?.[0] ?? 0;
      b.notes.step(dt);
      if (b.notes.v < 0) b.notes.v = b.notes.d = 0;
      // Whoever has money can't sit still.
      const beat = Math.floor((this.t - i * WAVE) / RIPPLE);
      if (beat !== b.beat && b.notes.to > 0 && b.hop.v < 1 && Math.abs(b.notes.d) < 5) b.hop.d += 420;
      b.beat = beat;
      b.hop.step(dt);
      if (b.hop.v < 0) b.hop.v = b.hop.d = 0;
    });
    this.tell();
    if (this.touring && this.t > ROUND) this.next();
  }
  /** Starts showing it by themselves again. */
  tour() {
    this.touring = true;
    this.next();
  }
  private next() {
    this.step_ = (this.step_ + 1) % ASKS.length;
    this.choose(ASKS[this.step_], false);
  }

  /* ---- drawing ---- */
  /** As big as the screen allows with everything on it. */
  layout(screen: number, longest: string[]) {
    const { root } = this, scrolled = scrollY, spots = this.bays.map((b) => b.spot);
    root.style.setProperty('--k', '0px');
    root.style.setProperty('--top', '0');
    root.style.minHeight = '0';
    // Room for the longest sentences, or the page would jump with them.
    root.querySelectorAll<HTMLElement>('#events p').forEach((p, i) => {
      const now = [...p.childNodes];
      p.style.minHeight = '';
      p.textContent = longest[i];
      p.style.minHeight = `${p.offsetHeight}px`;
      p.replaceChildren(...now);
    });
    const rows = new Set(spots.map((s) => s.offsetTop)).size, left = (screen - 1 - root.offsetHeight) / rows, wide = spots[0].clientWidth / (W - 52);
    root.style.minHeight = '';
    this.thick = clamp((left / wide - (BOTTOM - above(0))) / MOST, THIN, THICK);
    this.k = Math.max(0.15, Math.min(left / (BOTTOM - above(this.thick)), wide));
    root.style.setProperty('--k', `${this.k}px`);
    root.style.setProperty('--top', `${above(this.thick)}`);
    // Shorter for a moment, the page may have slipped away under the visitor.
    if (scrollY !== scrolled) scrollTo(0, scrolled);
    this.poses.clear();
    for (const pose of ROBOTS) this.pose(`robot ${pose}`, pose !== 'off', () => standing(robotIn(pose), L, CAT, pose !== 'off'));
    this.pose('money', true, () => stack(CAT, L.floor, MOST, this.thick));
    for (const b of this.bays) {
      b.shown = '';
      this.show(b.money, 'money');
    }
    this.draw(true);
  }
  private pose(name: string, lit: boolean, paint: () => void) {
    const c = document.createElement('canvas'), k = this.k * Math.min(this.finest, devicePixelRatio || 1), g = c.getContext('2d')!;
    [c.width, c.height] = [Math.ceil((W + 2 * EDGE) * k), Math.ceil((BOTTOM - above(this.thick)) * k)];
    g.setTransform(k, 0, 0, k, EDGE * k, -above(this.thick) * k);
    use(g, lit);
    paint();
    this.poses.set(name, c);
  }
  /** Drawn the first time it is needed: seven cats with five faces are too many to have ready. */
  private catPose(pose: CatPose, who: number) {
    const name = `cat ${pose} ${who}`;
    if (!this.poses.has(name))
      this.pose(name, pose !== 'scared', () => {
        const C = catIn(pose);
        cat(C, GROUND, pose !== 'scared', who);
        if (pose === 'toy') toy(C.hx.v + 32, C.hy.v + 58, -0.2, 0, 0.9);
      });
    return name;
  }
  private show(c: HTMLCanvasElement, name: string) {
    const from = this.poses.get(name)!, g = c.getContext('2d')!;
    if (c.width !== from.width || c.height !== from.height) [c.width, c.height] = [from.width, from.height];
    else g.clearRect(0, 0, c.width, c.height);
    g.drawImage(from, 0, 0);
  }
  private draw(all = false) {
    const { k, ask } = this;
    // One after the other, like dominoes: a phone can't change fourteen pictures in one frame.
    let fresh = all ? this.bays.length : 1;
    this.bays.forEach((b, i) => {
      const [accident, since] = this.at(i), sum = ask && this.sum(i, Math.max(0, accident)), rich = b.notes.to > 0;
      const off = accident === 0 && since < HAPPENS, asking = accident >= 0 && since >= HAPPENS && since < ASKS_ITSELF, over = accident >= 0 && since >= ASKS_ITSELF;
      const blink = (this.t - i * WAVE) % RIPPLE < 0.14;
      const robot: RobotPose = off ? 'off' : over && !sum ? 'shrug' : over ? (sum![0] ? 'generous' : 'fine') : asking && ask !== 'unguarded' ? 'asks' : 'fine';
      const cat: CatPose = off ? 'scared' : accident === 1 && !over ? 'toy' : rich ? 'rich' : blink ? 'blink' : over || accident > 0 ? 'poor' : 'waits';
      const look = `${robot} ${cat}`;
      if (look !== b.shown && fresh-- > 0) {
        const [was] = b.shown.split(' ');
        b.shown = look;
        if (robot !== was) this.show(b.robot, `robot ${robot}`);
        this.show(b.cat, this.catPose(cat, i));
        b.spot.classList.toggle('off', off);
      }
      const up = Math.min(b.notes.v, MOST + 1) * this.thick * k;
      b.money.style.transform = `translateY(${Math.max(0, MOST * this.thick * k - up)}px)`;
      b.cat.style.transform = `translateY(${-up - b.hop.v * k}px)`;
      // The number counts along with its pile, and there is none before there is something to count.
      if (!over) return;
      if (sum) this.say(b, '', 'paid ', 'twice: ', `${Math.round(b.notes.v)} of ${sum[1]}`);
      else this.say(b, 'no ', 'visit ', '', 'number');
    });
  }
}
