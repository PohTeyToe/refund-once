// All seven at once: each cat sits on one banknote for every real test in which its robot paid twice. Seven
// moving drawings are too much for a phone, so every piece is drawn once and the browser only slides it.
import { face, type Layout, makeCat, makeRobot, Spring, stepCat, WIDE } from './counter.ts';
import { cat, stack, standing, use } from './draw.ts';

const L: Layout = { ...WIDE, W: 340, floor: 552, stand: 520, robot: 236 };
const [THICK, MOST, EDGE, CAT, HEIGHT, GROUND] = [13, 20, 40, 98, L.floor + 20, L.floor + 20];
type Mood = 'generous' | 'fine' | 'shrug';

/** Lets everything on springs come to rest at once. */
const rest = <T extends object>(o: T) => {
  for (const v of Object.values(o)) if (v instanceof Spring) v.set(v.to);
  return o;
};
function robotIn(mood: Mood) {
  const R = makeRobot(L), shrug = mood === 'shrug';
  R.smile.to = { generous: 1, fine: 0.4, shrug: -0.8 }[mood];
  R.ly.to = mood === 'generous' ? -0.5 : 0.3;
  R.lx.to = -0.6;
  R.up.to = shrug ? 1 : 0;
  [R.gx.to, R.gy.to, R.rx.to, R.ry.to] = shrug ? [150, L.stand - 214, 322, L.stand - 214] : [L.robot - 108, L.stand - 70, L.robot + 104, L.stand - 70];
  return rest(R);
}
function catIn(mood: Mood) {
  const C = makeCat(CAT, GROUND);
  C.lift.set(20); // off the ground: its shadow stays there
  if (mood === 'generous') face(C, { low: 1, smile: 1, cheek: 0.4, ear: 0.1 });
  else face(C, { lid: 0.27, pupil: 0.4, ear: mood === 'shrug' ? 0.5 : 0.14 });
  C.lx.to = 0;
  stepCat(rest(C), GROUND, 0, 0.6);
  return rest(C);
}

type Bay = { spot: HTMLElement; robot: HTMLCanvasElement; money: HTMLCanvasElement; cat: HTMLCanvasElement; notes: Spring; to: number | null; wait: number; shown: string; says: string; label: HTMLElement };

export class Towers {
  seen = false;
  private readonly root: HTMLElement;
  private readonly bays: Bay[];
  private chosen = 0;
  private quiet = 9;
  private left = 0;
  private k = 1;

  constructor(root: HTMLElement, spots: HTMLElement[]) {
    this.root = root;
    this.bays = spots.map((spot) => {
      const [robot, money, cat] = ['robot', 'money', 'cat'].map((name) => Object.assign(document.createElement('canvas'), { className: name }));
      const till = Object.assign(document.createElement('i'), { ariaHidden: 'true' });
      till.append(money);
      spot.prepend(robot, till, cat);
      return { spot, robot, money, cat, notes: new Spring(0, 1.7, 0.62), to: 0, wait: 0, shown: '', says: '', label: spot.querySelector('small')! };
    });
  }
  /** Something still has to settle. */
  get busy() {
    return this.quiet < 1.8;
  }
  /** How often of how many, or `null`: this one can't do it. */
  set(results: ([twice: number, runs: number] | null)[], chosen: number, calm: boolean) {
    this.chosen = chosen;
    this.bays.forEach((b, i) => {
      const its = results[i], to = its && its[0];
      const says = its ? `${its[0]} of ${its[1]}` : 'can’t';
      if (says === b.says) return;
      if (!b.says) b.label.textContent = says; // from the start, or the page would change its height
      b.says = says;
      b.to = to;
      b.wait = calm ? 0 : Math.abs(i - chosen) * 0.09;
      this.quiet = 0;
    });
    if (calm) for (let i = 0; i < 400; i++) this.tick(1 / 120);
    this.draw();
  }
  private tick(dt: number) {
    this.quiet += dt;
    for (const b of this.bays) {
      if ((b.wait -= dt) <= 0) b.notes.to = b.to ?? 0;
      b.notes.step(dt);
      if (b.notes.v < 0) b.notes.v = b.notes.d = 0;
    }
  }
  step(dt: number) {
    this.left += Math.min(dt, 0.05);
    for (; this.left >= 1 / 120; this.left -= 1 / 120) this.tick(1 / 120);
    this.draw();
  }
  layout() {
    this.k = this.bays[0].spot.clientWidth / L.W;
    this.root.style.setProperty('--k', `${this.k}px`);
    for (const b of this.bays) {
      b.shown = '';
      this.paint(b.money, () => stack(CAT, L.floor, MOST, THICK));
    }
    this.draw();
  }
  private paint(c: HTMLCanvasElement, what: () => void) {
    const k = this.k * Math.min(2, devicePixelRatio || 1), [w, h] = [Math.ceil((L.W + 2 * EDGE) * k), Math.ceil(HEIGHT * k)];
    if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(k, 0, 0, k, EDGE * k, 0);
    use(g, true);
    what();
  }
  private draw() {
    this.bays.forEach((b, i) => {
      const mood: Mood = b.wait > 0 && b.shown ? (b.shown.split(' ')[0] as Mood) : b.to === null ? 'shrug' : b.to > 0 ? 'generous' : 'fine';
      const look = `${mood} ${i === this.chosen}`;
      if (look !== b.shown) {
        b.shown = look;
        this.paint(b.robot, () => standing(robotIn(mood), L, CAT, i === this.chosen));
        this.paint(b.cat, () => cat(catIn(mood), GROUND, true));
      }
      if (b.wait <= 0 && b.label.textContent !== b.says) b.label.textContent = b.says;
      const up = b.notes.v * THICK * this.k;
      b.money.style.transform = `translateY(${Math.max(0, MOST * THICK * this.k - up)}px)`;
      b.cat.style.transform = `translateY(${-up}px)`;
    });
  }
}
