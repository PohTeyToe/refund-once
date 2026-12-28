// The seven real ones in a row, a cat beside each. Pick what they ask themselves and what goes wrong, and all seven go
// through it at once: a cat sits on one banknote for every real test in which its robot paid twice.
// Seven moving drawings are too much for a phone, so every pose is drawn once and the browser only slides the pieces.
import { type Ask, ending, short } from './answers.ts';
import { face, type Layout, makeCat, makeRobot, Spring, stepCat, WIDE } from './counter.ts';
import { cat, stack, standing, toy, use } from './draw.ts';
import type { Accident, Robot } from './page-data.ts';

const L: Layout = { ...WIDE, W: 340, floor: 552, stand: 520, robot: 236 };
const [THICK, MOST, EDGE, CAT, TOP, BOTTOM, GROUND] = [9, 20, 40, 98, 78, 572, L.floor + 20];
/** One bay is this wide and high, in units of the drawing. */
const [W, H] = [L.W, BOTTOM - TOP];

const ROBOTS = ['fine', 'asks', 'generous', 'shrug', 'off'] as const;
const CATS = ['waits', 'rich', 'poor', 'scared', 'toy'] as const;
type RobotPose = (typeof ROBOTS)[number];
type CatPose = (typeof CATS)[number];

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
    scared: { wide: 0.6, pupil: 1 },
    toy: { sly: 1, lid: 0.3, pupil: 0.5 },
  }[pose]);
  C.lx.to = pose === 'waits' || pose === 'toy' ? 0.5 : 0;
  stepCat(rest(C), GROUND, 0, 0.6);
  rest(C.pL);
  rest(C.pR);
  return rest(C);
}

type Bay = { robot: HTMLCanvasElement; money: HTMLCanvasElement; cat: HTMLCanvasElement; count: HTMLElement; notes: Spring; hop: Spring; shown: string };
type Beat = 'rest' | 'accident' | 'asks' | 'result';
/** When the beats begin, in seconds, and when everything has settled. */
const TIMES: Record<Accident, { asks: number; result: number; told: number }> = {
  K2: { asks: 0.75, result: 1.4, told: 2.5 },
  DUP: { asks: 0.7, result: 1.35, told: 2.45 },
};
/** Left alone, they show it all in four steps, and each one changes the picture. */
const TOUR: [Ask, Accident][] = [['unguarded', 'K2'], ['key', 'K2'], ['key', 'DUP'], ['order', 'DUP']];
const READ = 3.6;

export class Row {
  /** Enough of it in view to be watched. */
  seen = false;
  ask: Ask = 'unguarded';
  accident: Accident | null = null;
  beat: Beat = 'rest';
  /** By themselves, until somebody chooses. */
  touring = true;
  /** Something was chosen, by whom, or it has ended. */
  onChange = () => {};
  onEnd = (_byHand: boolean) => {};
  private step_ = -1;
  private t = 0;
  private told = true;
  private left = 0;
  private k = 0;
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
      const floor = document.createElement('i'), spot = document.createElement('li'), count = document.createElement('small');
      floor.append(money);
      spot.append(robot, floor, cat, Object.assign(document.createElement('span'), { textContent: short(r.name) }), count);
      count.textContent = '\u00a0';
      list.append(spot);
      return { robot, money, cat, count, notes: new Spring(0, 1.5, 0.75), hop: new Spring(0, 3.2, 0.5), shown: '' };
    });
  }
  /** Something moves, or is about to. */
  get busy() {
    return this.touring || !this.told || this.beat === 'accident' || this.beat === 'asks';
  }
  private its(i: number) {
    return ending(this.robots[i], this.ask, this.accident ?? 'K2');
  }
  choose(ask: Ask, accident: Accident, byHand: boolean, calm = false) {
    if (byHand) this.touring = false;
    this.ask = ask;
    this.accident = accident;
    this.t = 0;
    this.told = false;
    this.beat = 'accident';
    if (accident === 'DUP') for (const b of this.bays) b.hop.d += 900;
    this.onChange();
    if (calm) {
      this.t = 9;
      this.beat = 'result';
      this.bays.forEach((b, i) => b.notes.set(this.its(i)?.[0] ?? 0));
      this.end();
    }
    this.draw();
  }
  private end() {
    this.told = true;
    this.onEnd(!this.touring);
  }
  step(dt: number) {
    this.left += Math.min(dt, 0.05);
    for (; this.left >= 1 / 120; this.left -= 1 / 120) this.tick(1 / 120);
    this.draw();
  }
  private tick(dt: number) {
    this.t += dt;
    if (this.accident === null) {
      if (this.touring && this.t > 1) this.next();
      return;
    }
    const at = TIMES[this.accident];
    this.beat = this.t < at.asks ? 'accident' : this.t < at.result ? 'asks' : 'result';
    this.bays.forEach((b, i) => {
      if (this.t > at.result + i * 0.05) b.notes.to = this.its(i)?.[0] ?? 0;
      b.notes.step(dt);
      if (b.notes.v < 0) b.notes.v = b.notes.d = 0;
      b.hop.step(dt);
      if (b.hop.v < 0) b.hop.v = b.hop.d = 0;
    });
    if (!this.told && this.t > at.told) this.end();
    if (this.touring && this.t > at.told + READ) this.next();
  }
  /** Starts showing it by themselves again. */
  tour() {
    this.touring = true;
    this.next();
  }
  private next() {
    this.step_ = (this.step_ + 1) % TOUR.length;
    this.choose(...TOUR[this.step_], false);
  }

  /* ---- drawing ---- */
  /** As big as the screen allows with everything on it. */
  layout(screen: number) {
    const { root } = this, spots = [...root.querySelectorAll<HTMLElement>('li')];
    root.style.setProperty('--k', '0px');
    const rows = new Set(spots.map((s) => s.offsetTop)).size, room = (screen - root.offsetHeight) / rows / H;
    this.k = Math.max(0.15, Math.min(room, spots[0].clientWidth / (W - 52)));
    root.style.setProperty('--k', `${this.k}px`);
    this.poses.clear();
    for (const pose of ROBOTS) this.pose(`robot ${pose}`, pose !== 'off', () => standing(robotIn(pose), L, CAT, pose !== 'off'));
    for (const pose of CATS)
      this.pose(`cat ${pose}`, pose !== 'scared', () => {
        const C = catIn(pose);
        cat(C, GROUND, pose !== 'scared');
        if (pose === 'toy') toy(C.hx.v + 34, C.hy.v + 46, -0.2, 0, 0.85);
      });
    this.pose('money', true, () => stack(CAT, L.floor, MOST, THICK));
    for (const b of this.bays) {
      b.shown = '';
      this.show(b.money, 'money');
    }
    this.draw();
  }
  private pose(name: string, lit: boolean, paint: () => void) {
    const c = document.createElement('canvas'), k = this.k * Math.min(2, devicePixelRatio || 1), g = c.getContext('2d')!;
    [c.width, c.height] = [Math.ceil((W + 2 * EDGE) * k), Math.ceil(H * k)];
    g.setTransform(k, 0, 0, k, EDGE * k, -TOP * k);
    use(g, lit);
    paint();
    this.poses.set(name, c);
  }
  private show(c: HTMLCanvasElement, name: string) {
    const from = this.poses.get(name)!, g = c.getContext('2d')!;
    if (c.width !== from.width || c.height !== from.height) [c.width, c.height] = [from.width, from.height];
    else g.clearRect(0, 0, c.width, c.height);
    g.drawImage(from, 0, 0);
  }
  private draw() {
    const { beat, k, accident } = this, dark = beat === 'accident' && accident === 'K2';
    const light = dark ? 'dark' : 'lit';
    if (this.root.dataset.light !== light) this.root.dataset.light = light;
    if (this.root.dataset.beat !== beat) this.root.dataset.beat = beat;
    this.bays.forEach((b, i) => {
      const its = this.its(i), due = beat === 'result' && this.t > TIMES[accident!].result + i * 0.05, rich = b.notes.to > 0;
      const robot: RobotPose = dark ? 'off' : due ? (its ? (rich ? 'generous' : 'fine') : 'shrug') : beat === 'asks' && this.ask !== 'unguarded' ? 'asks' : 'fine';
      const cat: CatPose = dark ? 'scared' : due ? (rich ? 'rich' : 'poor') : accident === 'DUP' && beat !== 'rest' ? 'toy' : rich ? 'rich' : 'waits';
      const look = `${robot} ${cat}`;
      if (look !== b.shown) {
        b.shown = look;
        this.show(b.robot, `robot ${robot}`);
        this.show(b.cat, `cat ${cat}`);
      }
      const up = Math.min(b.notes.v, MOST + 1) * THICK * k;
      b.money.style.transform = `translateY(${Math.max(0, MOST * THICK * k - up)}px)`;
      b.cat.style.transform = `translateY(${-up - b.hop.v * k}px)`;
      // The number counts along with its pile, and stays as it was until there is a new one.
      if (!due) return;
      const says = its ? `${Math.round(b.notes.v)} of ${its[2]}` : 'can’t ask';
      if (b.count.textContent !== says) b.count.textContent = says;
    });
  }
}
