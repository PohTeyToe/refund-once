// The seven real ones in a row, a cat beside each. Pick what they ask themselves before they pay, and all seven go through
// the two measured accidents, one after the other: unplugged right after paying, then the same toy again. A cat sits on
// one banknote for every real test in which its robot paid twice.
// Seven moving drawings are too much for a phone, so every pose is drawn once and the browser only slides the pieces.
import { type Ask, ASKS, ending, short } from './answers.ts';
import { clamp, face, type Layout, makeCat, makeRobot, Spring, stepCat, WIDE } from './counter.ts';
import { cat, shut, stack, standing, toy, use } from './draw.ts';
import { ACCIDENTS, type Robot } from './page-data.ts';

const L: Layout = { ...WIDE, W: 340, floor: 552, stand: 520, robot: 236 };
const [MOST, EDGE, CAT, BOTTOM, GROUND, W] = [40, 40, 98, 572, L.floor + 20, L.W];
/** How thick a banknote is, where there is plenty of room and where there isn't. */
const [THICK, THIN] = [7, 4.5];
/** Where the drawing has to begin for a cat on all of them. */
const above = (thick: number) => 224 - MOST * thick;

const ROBOTS = ['fine', 'asks', 'generous', 'firm', 'off', 'shut'] as const;
type RobotPose = (typeof ROBOTS)[number];
const CATS = ['waits', 'scared', 'rich', 'toy', 'poor', 'blink', 'sad'] as const;
type CatPose = (typeof CATS)[number];

/** Lets everything on springs come to rest at once. */
const rest = <T extends object>(o: T) => {
  for (const v of Object.values(o)) if (v instanceof Spring) v.set(v.to);
  return o;
};
function robotIn(pose: Exclude<RobotPose, 'shut'>) {
  const R = makeRobot(L);
  R.smile.to = { fine: 0.4, asks: 0, generous: 1, firm: -0.3, off: 0 }[pose];
  R.lx.to = pose === 'asks' ? 0.5 : -0.6;
  R.ly.to = { fine: 0.3, asks: -0.9, generous: -0.3, firm: 0.2, off: 0.6 }[pose];
  R.up.to = pose === 'asks' ? 1 : 0;
  if (pose === 'firm') [R.brow.to, R.lid.to] = [1, 0.3];
  if (pose === 'off') [R.hx.to, R.hy.to, R.tilt.to, R.lean.to, R.lid.to] = [-22, 38, -0.3, -14, 0.55];
  [R.gx.to, R.gy.to, R.rx.to, R.ry.to] = [L.robot - 108, L.stand - 70, L.robot + 92, L.stand - 74];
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
    sad: { ear: 0.95, wide: 0.35, pupil: 1, tilt: -0.12, smile: -1.6 },
  }[pose]);
  C.lx.to = pose === 'waits' || pose === 'toy' ? 0.5 : 0;
  stepCat(rest(C), GROUND, 0, 0.6);
  rest(C.pL);
  rest(C.pR);
  return rest(C);
}

type Bay = { spot: HTMLElement; robot: HTMLCanvasElement; money: HTMLCanvasElement; cat: HTMLCanvasElement; visit: HTMLElement; count: ChildNode[]; notes: Spring; hop: Spring; shown: string; beat: number };

/** How far one robot is behind its neighbour, and what each of them goes through in an accident. */
const [WAVE, HAPPENS, ASKS_ITSELF] = [0.15, 0.75, 1.35];
/** When the accidents begin, how long after that the numbers and then the sentence come, and when the round is over. Where
 *  nobody is paid twice there is no money to wait for, and the cats try once more in vain. */
const PLAN = { begins: [0.35, 4.75], counts: 2.9, told: 3.15, end: 10.2, again: 99 };
const IN_VAIN = { begins: [0.3, 3.5], counts: 2.4, told: 2.55, end: 8, again: 2 };
/** What each of the pieces covers, in units of the drawing: left, top, right, bottom. No more than that, because every layer
 *  has to be put on the screen in each frame. The money gets its top when the thickness is known. */
const COVERS = { robot: [80, 112, W + EDGE, BOTTOM], cat: [-EDGE, 236, 276, BOTTOM], money: [0, 0, 196, L.floor + 2] };
type Piece = keyof typeof COVERS;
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
  private get plan() {
    return this.ask === 'order' ? IN_VAIN : PLAN;
  }
  /** This question wasn't tested there: its stall stays closed. */
  private shut(i: number) {
    return !!this.ask && !ending(this.robots[i], this.ask, 'K2');
  }
  private t = 0;
  private begun = 0;
  private told = 0;
  private left = 0;
  private ready: ReturnType<typeof setTimeout> | undefined;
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
      // The number of the visit, held up while that is what they ask about. One of them isn't told: closed.
      const visit = Object.assign(document.createElement('b'), { ariaHidden: 'true', className: ending(r, 'key', 'K2') ? '' : 'none', textContent: 'not tested' });
      // Two of its words go where there is no room for them.
      const word = (className: string) => Object.assign(document.createElement('span'), { className });
      const count = [document.createTextNode('\u00a0'), word('wide'), word('twice'), document.createTextNode(''), word('wide'), word('narrow'), document.createTextNode('')];
      small.append(...count);
      spot.append(robot, floor, visit, cat, Object.assign(document.createElement('span'), { className: 'name', textContent: short(r.name) }), small);
      list.append(spot);
      const bay = { spot, robot, money, cat, visit, count, notes: new Spring(0, 1.5, 0.75), hop: new Spring(0, 3.2, 0.5), shown: '', beat: 0 };
      spot.addEventListener('pointerdown', () => (bay.hop.d += 700));
      return bay;
    });
  }
  /** Tests that paid twice and all tests, up to and with this accident. Null: that wasn't tested. */
  private sum(i: number, accident: number): [number, number] | null {
    const its = ACCIDENTS.slice(0, accident + 1).map((a) => ending(this.robots[i], this.ask!, a));
    return its.every(Boolean) ? [its.reduce((n, e) => n + e![0], 0), its.reduce((n, e) => n + e![2], 0)] : null;
  }
  /** Which accident this one is in, and for how long. */
  private at(i: number): [accident: number, since: number] {
    const t = this.t - i * WAVE, { begins } = this.plan, accident = t < begins[0] ? -1 : t < begins[1] ? 0 : 1;
    return [accident, accident < 0 ? 0 : t - begins[accident]];
  }
  choose(ask: Ask, byHand: boolean, calm = false) {
    if (byHand) this.touring = false;
    this.ask = ask;
    this.root.dataset.asks = ask;
    this.t = calm ? 60 : 0;
    this.begun = this.told = 0;
    this.bays.forEach((b, i) => {
      // The old money is gone at once, and whoever sat on it comes down.
      b.hop.v += b.notes.v * this.thick;
      b.notes.set(0);
      this.say(b, '\u00a0');
      if (!b.visit.className) b.visit.textContent = calm ? '2' : '1';
      if (!calm) return;
      b.hop.set(0);
      b.notes.set(this.sum(i, 1)?.[0] ?? 0);
    });
    this.onChange();
    this.tell();
    this.draw(calm, true);
  }
  /** Everybody who listens hears what has begun and what is over by now. */
  private tell() {
    const { begins, told } = this.plan;
    while (this.begun < 2 && this.t >= begins[this.begun]) this.onBegin(this.begun++);
    while (this.told < 2 && this.t >= begins[this.told] + told) this.onEnd(this.told++, !this.touring);
  }
  private say(b: Bay, ...words: string[]) {
    b.count.forEach((e, i) => {
      if (e.textContent !== (words[i] ?? '')) e.textContent = words[i] ?? '';
    });
  }
  step(dt: number) {
    this.left += Math.min(dt, 0.5);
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
      const [accident, since] = this.at(i), was = since - dt, { again } = this.plan;
      if (accident === 1 && since >= again && was < again) b.hop.d += 700;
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
    if (this.touring && this.t > this.plan.end) this.next();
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
  layout(screen: number, sentences: Node[][][]) {
    const { root } = this, scrolled = scrollY, spots = this.bays.map((b) => b.spot);
    root.style.setProperty('--k', '0px');
    root.style.setProperty('--top', '0');
    root.style.minHeight = '0';
    // Room for the longest sentences, or the page would jump with them.
    root.querySelectorAll<HTMLElement>('#events p').forEach((p, i) => {
      const now = [...p.childNodes];
      p.style.minHeight = '';
      const heights = sentences[i].map((s) => (p.replaceChildren(...s), p.offsetHeight));
      p.style.minHeight = `${Math.max(...heights)}px`;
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
    for (const pose of ROBOTS) this.pose(`robot ${pose}`, pose !== 'off', () => (pose === 'shut' ? shut(L, CAT) : standing(robotIn(pose), L, CAT, pose !== 'off')));
    this.pose('money', true, () => stack(CAT, L.floor, MOST, this.thick));
    for (const b of this.bays) {
      b.shown = '';
      for (const piece of ['robot', 'money', 'cat'] as const) {
        const [l, t, r, bottom] = this.covers(piece);
        Object.assign(b[piece].style, { left: `calc(50% + ${(l - W / 2) * this.k}px)`, top: `${(t - above(this.thick)) * this.k}px`, width: `${(r - l) * this.k}px`, height: `${(bottom - t) * this.k}px` });
      }
      this.show(b.money, 'money');
    }
    this.draw(true);
    this.getReady();
  }
  private covers(piece: Piece) {
    const [l, t, r, b] = COVERS[piece];
    return [l, Math.max(piece === 'money' ? L.floor - MOST * this.thick - 2 : t, above(this.thick)), r, b];
  }
  private pose(name: string, lit: boolean, paint: () => void) {
    const [l, t, r, b] = this.covers(name.split(' ')[0] as Piece);
    const c = document.createElement('canvas'), k = this.k * Math.min(this.finest, devicePixelRatio || 1), g = c.getContext('2d', { willReadFrequently: true })!;
    [c.width, c.height] = [Math.ceil((r - l) * k), Math.ceil((b - t) * k)];
    g.setTransform(k, 0, 0, k, -l * k, -t * k);
    use(g, lit);
    paint();
    this.poses.set(name, c);
  }
  /** All the cats with all their faces, one every now and then, before anybody needs them. */
  private getReady() {
    clearTimeout(this.ready);
    const all = CATS.flatMap((pose) => this.bays.map((_, who) => [pose, who] as const));
    const one = () => {
      const next = all.shift();
      if (!next) return;
      this.catPose(...next);
      this.ready = setTimeout(one, 40);
    };
    this.ready = setTimeout(one, 400);
  }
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
    const from = this.poses.get(name)!, g = c.getContext('2d', { willReadFrequently: true })!;
    if (c.width !== from.width || c.height !== from.height) [c.width, c.height] = [from.width, from.height];
    else g.clearRect(0, 0, c.width, c.height);
    g.drawImage(from, 0, 0);
  }
  private draw(all = false, lightsOn = false) {
    const { k, ask, plan } = this;
    // One after the other, like dominoes: a phone can't change fourteen pictures in one frame.
    let fresh = all ? this.bays.length : 1;
    this.bays.forEach((b, i) => {
      const [accident, since] = this.at(i), closed = this.shut(i), sum = ask && this.sum(i, Math.max(0, accident)), rich = b.notes.to > 0;
      const off = accident === 0 && since < HAPPENS && !closed, asking = accident >= 0 && since >= HAPPENS && since < ASKS_ITSELF, over = accident >= 0 && since >= ASKS_ITSELF;
      const blink = (this.t - i * WAVE) % RIPPLE < 0.14, vain = accident === 1 && since >= plan.again;
      const robot: RobotPose = closed ? 'shut' : off ? 'off' : over ? (sum![0] ? 'generous' : accident && ask === 'order' ? 'firm' : 'fine') : asking && ask !== 'unguarded' ? 'asks' : 'fine';
      const cat: CatPose = off ? 'scared' : (accident === 1 && !over) || (vain && since < plan.again + 0.65) ? 'toy' : rich ? 'rich' : blink ? 'blink' : vain ? 'sad' : (over || accident > 0) && !closed ? 'poor' : 'waits';
      const look = `${robot} ${cat}`;
      // What only fits the last round, the dark and a closed stall, goes at once.
      if (look !== b.shown && ((lightsOn && /^(off|shut) /.test(b.shown)) || fresh-- > 0)) {
        const [was] = b.shown.split(' ');
        b.shown = look;
        if (robot !== was) this.show(b.robot, `robot ${robot}`);
        this.show(b.cat, this.catPose(cat, i));
        b.spot.classList.toggle('off', off);
      }
      const up = Math.min(b.notes.v, MOST + 1) * this.thick * k;
      b.money.style.transform = `translateY(${Math.max(0, MOST * this.thick * k - up)}px)`;
      b.cat.style.transform = `translateY(${-up - b.hop.v * k}px)`;
      // The numbers come when all the money lies there, one thing after the other. Closed means no number at all.
      if (!over || closed) return;
      if (this.t - plan.begins[accident] < plan.counts) this.say(b, '\u00a0');
      else this.say(b, '', 'paid ', 'twice: ', `${sum![0]}`, ' of ', '/', `${sum![1]}`);
    });
  }
}
