// Puts a counter on the page: sizes it, draws it, and lets a hand at the plug and the cat. The room behind it never
// moves, so it is drawn once for the light and once for the dark.
import { clamp, type Counter, type Layout } from './counter.ts';
import { PAL, room, scene, use } from './draw.ts';
import type { Guest } from './film.ts';

type Made = Counter & { guest?: Guest | null; swept?: { n: number; x: number } | null };
export class Stage<C extends Made> {
  readonly root: HTMLElement;
  show!: C;
  /** Enough of it in view to be watched. */
  seen = false;
  readonly wide: Layout;
  readonly tall: Layout;
  scale = 1;
  private x = 0;
  private y = 0;
  private width = 0;
  private height = 0;
  private dots = 1;
  /** At most this many dots to a pixel. Every one of them costs time on each frame: everybody starts
   *  with fewer than a sharp screen has, and anything that can't keep up gets fewer still (main.ts). */
  finest = 1.5;
  private hot = false;
  private left = 0;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** The button, and the plug itself where the button is somewhere else. */
  private readonly plug: HTMLElement;
  private readonly grip: HTMLElement;
  private rooms: Record<string, HTMLCanvasElement> = {};
  private readonly make: (L: Layout, before?: C) => C;
  /** Somebody touched something. */
  onHand = () => {};
  /** Draws something else instead: the still version. */
  still: ((ctx: CanvasRenderingContext2D, w: number, h: number, dots: number) => void) | null = null;
  /** For people who ask for less motion nothing is played by hand here; main.ts shows how it ends. */
  calm = false;
  onDraw = (_show: C) => {};

  constructor(root: HTMLElement, wide: Layout, tall: Layout, make: (L: Layout, before?: C) => C) {
    this.root = root;
    this.wide = wide;
    this.tall = tall;
    this.make = make;
    this.canvas = root.querySelector('canvas')!;
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    this.plug = root.querySelector('.plug')!;
    this.grip = root.querySelector('.grip')!;
    this.hands();
  }

  layout() {
    const { root, canvas } = this;
    const L = innerWidth / innerHeight < 0.95 ? this.tall : this.wide;
    root.classList.toggle('tall', L.tall);
    [this.width, this.height] = [root.clientWidth, root.clientHeight];
    this.dots = Math.min(this.finest, devicePixelRatio || 1);
    const [w, h] = [Math.round(this.width * this.dots), Math.round(this.height * this.dots)];
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    if (this.show?.L !== L) this.show = this.make(L, this.show);
    const words = root.querySelector<HTMLElement>('.words')!.offsetHeight;
    this.scale = Math.max(0.2, Math.min(this.width / L.W, (this.height - words) / (L.bottom - L.top)));
    this.x = Math.max(0, (this.width - L.W * this.scale) / 2);
    this.y = this.height - words - L.bottom * this.scale;
    root.style.setProperty('--u', `${this.scale}px`);
    const { socket, label } = L, edge = this.x / this.scale, end = socket.x + L.plug * 72 + edge;
    this.put(this.grip, -edge, socket.y - L.box / 2, end, L.box);
    if (label) this.put(this.plug, label.x, label.y, label.w, label.h);
    else this.put(this.plug, -edge, socket.y - L.box / 2, end, L.box);
    this.plug.style.setProperty('--sign', `${(L.plug * 72 + 44) * this.scale}px`);
    this.rooms = {};
    if (this.still) return this.still(this.ctx, this.width, this.height - words, this.dots);
    this.back(true);
    this.back(false);
    this.draw();
  }
  /** Lays a button over a part of the drawing. */
  put(e: HTMLElement, x: number, y: number, w?: number, h?: number) {
    const k = this.scale;
    e.style.left = `${this.x + x * k}px`;
    e.style.top = `${this.y + y * k}px`;
    if (w) e.style.width = `${w * k}px`;
    if (h) e.style.height = `${h * k}px`;
  }
  private get right() {
    return (this.width - this.x) / this.scale;
  }
  private back(lit: boolean) {
    const key = String(lit);
    if (this.rooms[key]) return this.rooms[key];
    const c = document.createElement('canvas');
    [c.width, c.height] = [this.canvas.width, this.canvas.height];
    const g = c.getContext('2d', { alpha: false })!, k = this.scale;
    g.setTransform(k * this.dots, 0, 0, k * this.dots, this.x * this.dots, this.y * this.dots);
    use(g, lit);
    room(this.show.L, -this.x / k, -this.y / k, this.right, (this.height - this.y) / k);
    return (this.rooms[key] = c);
  }
  draw() {
    if (this.still) return;
    const { ctx, show, dots } = this, k = this.scale * dots;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.back(show.power), 0, 0);
    ctx.setTransform(k, 0, 0, k, this.x * dots, this.y * dots);
    use(ctx, show.power);
    scene(show, show.guest ?? null, this.right, this.hot);
    this.mark('light', show.power ? 'lit' : 'dark');
    this.mark('phase', show.R.phase);
    this.mark('paid', String(show.paid));
    this.onDraw(show);
  }
  private mark(key: string, value: string) {
    if (this.root.dataset[key] !== value) this.root.dataset[key] = value;
  }
  step(dt: number) {
    this.left += clamp(dt, 0, 0.05);
    for (; this.left >= 1 / 120; this.left -= 1 / 120) this.show.step(1 / 120);
  }

  /* ---- hands ---- */
  private hands() {
    const at = (e: PointerEvent): [number, number] => {
      const r = this.canvas.getBoundingClientRect();
      return [(e.clientX - r.left - this.x) / this.scale, (e.clientY - r.top - this.y) / this.scale];
    };
    const onPlug = (e: PointerEvent) => {
      const [x, y] = at(e), p = this.show.plug;
      return x > p.x - 60 && x < p.x + 150 && Math.abs(y - p.y) < 80;
    };
    let held: { x: number; y: number; wasIn: boolean; far: boolean } | null = null;
    const answer = () => {
      this.draw();
      this.onHand();
    };
    const down = (e: PointerEvent) => {
      if (this.calm || e.button) return;
      const button = e.currentTarget !== this.canvas;
      if (button || (!this.show.plug.in && onPlug(e))) {
        const wasIn = this.show.plug.in;
        held = { x: e.clientX, y: e.clientY, wasIn, far: false };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        if (wasIn) this.show.cut('hand');
        return answer();
      }
      const [x, y] = at(e), { C, L } = this.show;
      if (Math.abs(x - C.x) > 90 || y < C.hy.v - 90 || y > L.floor + 20) return;
      this.show.stroke();
      answer();
    };
    const up = () => {
      if (!held) return;
      if (held.far) this.show.letGo();
      else if (!held.wasIn) this.show.plugIn('hand');
      held = null;
      answer();
    };
    const move = (e: PointerEvent) => {
      this.hot = e.pointerType !== 'touch' && (e.currentTarget !== this.canvas || onPlug(e));
      if (!held) return;
      if (!e.buttons) return up(); // let go where the page couldn't see it
      if (!held.far && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 8) {
        held.far = true;
        this.show.grab();
      }
      if (held.far) this.show.drag(...at(e));
    };
    for (const e of [this.plug, this.grip, this.canvas]) {
      e.addEventListener('pointerdown', down);
      e.addEventListener('pointermove', move);
      e.addEventListener('pointerleave', () => (this.hot = false));
      for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(end, up);
    }
    // By keyboard or a screen reader: a click without a pointer.
    this.plug.addEventListener('click', (e) => {
      if (e.detail || this.calm) return;
      if (this.show.plug.in) this.show.cut('hand');
      else this.show.plugIn('hand');
      answer();
    });
  }
}

/** For people who ask for less motion: the same story as three pictures. */
export function threePictures(make: (L: Layout) => Counter, wide: Layout, tall: Layout) {
  return (ctx: CanvasRenderingContext2D, W: number, H: number, dots: number) => {
    const column = W / H < 1, L: Layout = { ...(column ? wide : tall), still: true };
    const [w, h] = column ? [W, H / 3] : [W / 3, H], show = make(L);
    const flying = (n: number) => () => show.paid === n && show.fly.length > 0 && show.fly[0].t > 0.15;
    const moments = [flying(1), () => !show.power && show.t - show.plug.out > 0.25, flying(2)];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PAL.lit.floor;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    moments.forEach((now, i) => {
      while (!now() && show.t < 30) show.step(1 / 120);
      const [x, y] = column ? [0, i * h] : [i * w, 0];
      // The whole room where there is space for it, or else only as much of it as can still be read.
      const whole = column ? [0, 130, L.W - 10] : [0, 40, L.W - 10], close = column ? [195, 130, 850] : [0, 400, L.W];
      const fit = ([, top, wide]: number[]) => Math.min(w / wide, h / (L.bottom - top));
      const view = fit(whole) * 36 * L.till.s < 13 ? close : whole, k = fit(view);
      if (view === close) L.list = { ...L.list, y: -500 }; // half a list says nothing
      const [X, Y] = [Math.max(0, (w - view[2] * k) / 2) - view[0] * k, h - L.bottom * k];
      ctx.save();
      ctx.setTransform(dots, 0, 0, dots, x * dots, y * dots);
      ctx.beginPath();
      ctx.rect(0, 0, w - (column || i === 2 ? 0 : 6), h - (column ? 6 : 0));
      ctx.clip();
      ctx.transform(k, 0, 0, k, X, Y);
      use(ctx, show.power);
      room(L, -X / k, -Y / k, (w - X) / k, (h - Y) / k);
      scene(show, null, (w - X) / k, false);
      ctx.restore();
    });
  };
}
