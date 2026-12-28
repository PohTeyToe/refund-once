// The two things a visitor can take hold of: the lever and Payments' plug, by tap, drag or keyboard. Only the
// knob itself can be dragged, so a thumb anywhere else scrolls the page. Let go halfway and nothing happened.
import { clamp, type P, reduced, Spring } from './draw.ts';

const FAR = 46; // how far to drag before it goes

export class Pull {
  /** 0 at rest, 1 pulled. */
  readonly p = new Spring(0, 150, 13);
  held = false;
  /** A visitor moved it, and it may still be swinging back: that goes on even while the scene stands still. */
  byHand = false;
  private readonly knob: HTMLElement;

  constructor(button: HTMLButtonElement, fire: () => void, wake: () => void) {
    this.knob = button.querySelector('i')!;
    const go = () => {
      this.held = false;
      this.p.target = 0;
      fire();
      wake();
    };
    let from: P | null = null, dragged = false;
    this.knob.addEventListener('pointerdown', (e) => {
      if (e.button || button.disabled) return;
      from = [e.clientX, e.clientY];
      dragged = false;
      this.held = this.byHand = true;
      this.knob.setPointerCapture(e.pointerId);
    });
    this.knob.addEventListener('pointermove', (e) => {
      if (!from) return;
      if (!e.buttons) return release(); // let go where the page couldn't see it
      const [dx, dy] = [e.clientX - from[0], e.clientY - from[1]], d = Math.max(Math.abs(dx), dy);
      if (Math.hypot(dx, dy) > 5) dragged = true;
      this.p.x = this.p.target = clamp(d / FAR);
      this.p.v = 0;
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
      this.p.target = 0;
      wake();
    };
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) this.knob.addEventListener(end, release);
    button.addEventListener('click', (e) => {
      // A drag ends in a click too, but a key press (no detail) always counts.
      if (dragged && e.detail) return;
      from = null;
      this.p.v = reduced() ? 0 : 23;
      go();
    });
  }
}
