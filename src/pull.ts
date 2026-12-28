// The one thing a visitor does here: pull. A lever or a cord with a red knob, by tap, drag or keyboard. Only
// the knob can be dragged, so a thumb anywhere else scrolls the page. Let go halfway and nothing happened.
import { C, clamp, el, type P, reduced, set, Spring, word } from './draw.ts';

const FAR = 46; // how far to drag before it goes

export class Pull {
  readonly p: Spring;
  readonly swing = new Spring(0, 60, 3.4);
  held = false;
  private readonly lever: boolean;
  private readonly knob: HTMLElement;
  private readonly label: HTMLElement;
  private readonly rope: Element;
  private readonly foot: Element;
  private readonly ball: Element;
  private readonly name: Element;
  /** Where the knob rests, how big it is, and for a lever the height of its pole. */
  private at: P = [0, 0];
  private r = 20;
  private pole = 0;

  constructor(
    button: HTMLButtonElement,
    parent: Element,
    fire: () => void,
    wake: () => void,
  ) {
    this.lever = button.classList.contains('lever');
    this.knob = button.querySelector('i')!;
    this.label = button.querySelector('span')!;
    this.p = this.lever ? new Spring(0, 150, 11) : new Spring(0, 230, 9);
    const g = el(parent, 'g');
    this.rope = el(g, 'path', { fill: 'none', stroke: C.ink, 'stroke-linecap': 'round' });
    this.foot = el(g, 'path', { fill: C.ink });
    this.ball = el(g, 'circle', { fill: C.red });
    this.name = word(g, this.lever ? 'PULL' : '', C.cream);

    const go = () => {
      this.held = false;
      this.p.target = this.swing.target = 0;
      fire();
      wake();
    };
    let from: P | null = null, dragged = false;
    this.knob.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      from = [e.clientX, e.clientY];
      dragged = false;
      this.held = true;
      this.knob.setPointerCapture(e.pointerId);
    });
    this.knob.addEventListener('pointermove', (e) => {
      if (!from) return;
      if (!e.buttons) return release(); // let go where the page couldn't see it
      const [dx, dy] = [e.clientX - from[0], e.clientY - from[1]];
      const d = this.lever ? Math.max(Math.abs(dx), dy) : dy;
      if (Math.hypot(dx, dy) > 5) dragged = true;
      this.p.x = this.p.target = clamp(d / FAR, -0.2, 1);
      this.p.v = 0;
      if (!this.lever) this.swing.x = this.swing.target = clamp(dx, -40, 40);
      wake();
      if (d < FAR) return;
      from = null;
      go();
    });
    const release = () => {
      // The click of a drag comes right after this, if it comes at all.
      setTimeout(() => (dragged = false));
      if (!from) return;
      from = null;
      this.held = false;
      this.p.target = this.swing.target = 0;
      wake();
    };
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) this.knob.addEventListener(end, release);
    button.addEventListener('click', (e) => {
      // A drag ends in a click too, but a key press (no detail) always counts.
      if (dragged && e.detail) return;
      from = null;
      this.p.v = reduced() ? 0 : 23;
      this.swing.v = reduced() ? 0 : 60;
      go();
    });
  }

  /** Reads the knob's place from the page. */
  measure(root: DOMRect, pole = 0) {
    const k = this.knob.getBoundingClientRect();
    this.at = [k.left + k.width / 2 - root.left, k.top + k.height / 2 - root.top];
    this.r = k.width / 2;
    this.pole = pole;
  }
  step(dt: number) {
    return [this.p.step(dt), this.swing.step(dt)].some(Boolean);
  }
  draw(tilt = 0.68) {
    const [x, y] = this.at, r = this.r;
    if (this.lever) {
      const a = clamp(this.p.x, -0.3, 1.1) * tilt, len = this.pole, u = len / 0.5;
      const tip: P = [x + Math.sin(a) * len * 0.9, y + len - Math.cos(a) * len];
      set(this.rope, { d: `M${x} ${y + len}L${tip}`, 'stroke-width': u * 0.05 });
      set(this.foot, { d: `M${x - u * 0.13} ${y + len + 1}a${u * 0.13} ${u * 0.13} 0 0 1 ${u * 0.26} 0z` });
      set(this.ball, { cx: tip[0], cy: tip[1], r });
      set(this.name, { x: tip[0], y: tip[1] + r * 0.17, 'font-size': r * 0.48 });
      return;
    }
    const down = this.p.x * r * 1.5, side = this.swing.x;
    set(this.rope, { d: `M${x} -4Q${x + side * 0.1} ${(y + down) * 0.5} ${x + side} ${y + down}`, 'stroke-width': Math.max(3, r * 0.16) });
    set(this.ball, { cx: x + side, cy: y + down, r });
    this.label.style.transform = `translate(${side}px, ${down}px)`;
  }
  nudge() {
    this.p.v = 4.5;
  }
}
