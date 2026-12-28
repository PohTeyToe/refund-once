// Puts a counter on the page: sizes it, draws it, and lets a hand at the plug and the cat. The room behind it never
// moves: it is drawn once with the light on and once in the dark, and kept. The canvas with the figures is no higher than
// they need, and on it only the spots are painted again where something has changed. The wall above it stands on a canvas
// of its own, and below it there is only floor, so that nothing on the page has to be put on the screen twice.
import { clamp, type Counter, highest, type Layout } from './counter.ts';
import { counter, PAL, PARTS, paint, room, scene, use } from './draw.ts';
import type { Guest } from './film.ts';

type Rect = [left: number, top: number, right: number, bottom: number];
const meet = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const both = (a: Rect, b: Rect): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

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
  dots = 1;
  /** At most this many dots to a pixel. Every one of them costs time on each frame: everybody starts
   *  with fewer than a sharp screen has, and anything that can't keep up gets fewer still (main.ts). */
  finest = 1.5;
  private hot = false;
  private left = 0;
  private processor: boolean | null = null;
  private canvas: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  /** The button, and the plug itself where the button is somewhere else. */
  private readonly plug: HTMLElement;
  private readonly grip: HTMLElement;
  private rooms: HTMLCanvasElement[] = [];
  private readonly wall = Object.assign(document.createElement('canvas'), { ariaHidden: 'true' });
  private listen: (e: HTMLElement) => void;
  /** Where the canvas with the figures begins, in pixels from the top. */
  private top = 0;
  /** Where every piece was painted last, in the canvas's own dots, and what it looked like. */
  private last: { at: Rect | null; look: string }[] = [];
  private lit: boolean | null = null;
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
    root.prepend(this.wall);
    this.plug = root.querySelector('.plug')!;
    this.grip = root.querySelector('.grip')!;
    this.listen = this.hands();
    for (const e of [this.plug, this.grip]) this.listen(e);
  }
  /** Browsers leave the painting to the graphics chip. Without one, Safari's engine imitates it, which takes several times
   *  as long as painting without. A canvas can ask for that, but only before it is first used, so this is a new one. */
  private byProcessor(yes: boolean) {
    if (this.processor === yes) return;
    this.processor = yes;
    const ask = (c: HTMLCanvasElement) => c.getContext('2d', { alpha: false, willReadFrequently: yes })!;
    this.rooms = [0, 1].map(() => document.createElement('canvas'));
    this.rooms.forEach(ask);
    const canvas = this.canvas.cloneNode() as HTMLCanvasElement;
    this.ctx = ask(canvas);
    this.canvas.replaceWith(canvas);
    this.canvas = canvas;
    this.listen(this.canvas);
  }

  layout() {
    const { root } = this;
    const L = innerWidth / innerHeight < 0.95 ? this.tall : this.wide;
    root.classList.toggle('tall', L.tall);
    [this.width, this.height] = [root.clientWidth, root.clientHeight];
    this.dots = Math.min(this.finest, devicePixelRatio || 1);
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
    // From where to where the figures reach, in steps of four pixels, which are whole dots at every sharpness.
    const k = this.scale, from = Math.max(0, Math.floor((this.y + highest(L) * k) / 4) * 4), to = Math.min(this.height, Math.ceil((this.y + (L.floor + 40) * k) / 4) * 4);
    // Every frame the whole canvas goes to the screen. Up to about a laptop's worth of dots that takes no time.
    this.byProcessor(this.width * (to - from) * this.dots ** 2 < 3.5e6);
    const { canvas, dots } = this;
    if (this.still) {
      this.top = this.wall.height = 0;
      this.size(canvas, this.height);
      return this.still(this.ctx, this.width, this.height - words, dots);
    }
    this.rooms.forEach((c, dark) => {
      this.size(c, this.height);
      const g = c.getContext('2d')!;
      g.setTransform(k * dots, 0, 0, k * dots, this.x * dots, this.y * dots);
      use(g, !dark);
      room(L, -this.x / k, -this.y / k, this.right, (this.height - this.y) / k);
      counter(L, this.right);
    });
    this.top = from;
    this.size(canvas, to - from);
    this.size(this.wall, from);
    this.lit = null;
    this.draw();
  }
  private size(c: HTMLCanvasElement, height: number) {
    [c.width, c.height] = [Math.round(this.width * this.dots), Math.round(height * this.dots)];
    c.style.height = `${height}px`;
    if (c === this.canvas) c.style.top = `${this.top}px`;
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
  draw() {
    if (this.still) return;
    const { show, wall } = this;
    if (wall.height && this.lit !== show.power) wall.getContext('2d', { alpha: false, willReadFrequently: true })!.drawImage(this.rooms[show.power ? 0 : 1], 0, 0);
    for (const spot of this.changed()) this.repaint(spot);
    this.mark('light', show.power ? 'lit' : 'dark');
    this.mark('phase', show.R.phase);
    this.mark('paid', String(show.paid));
    this.onDraw(show);
  }
  /** The spots in which something isn't as it was, none of them overlapping. */
  private changed(): Rect[] {
    const { show, dots, canvas, last } = this, k = this.scale * dots, [x, y] = [this.x * dots, (this.y - this.top) * dots];
    const all = this.lit !== show.power, spots: Rect[] = all ? [[0, 0, canvas.width, canvas.height]] : [];
    this.lit = show.power;
    PARTS.forEach((part, i) => {
      const box = part.box(show), look = `${this.hot} ${part.needs(show).join()}`;
      const at: Rect | null = box && [Math.max(0, Math.floor(x + box[0] * k)), Math.max(0, Math.floor(y + box[1] * k)), Math.min(canvas.width, Math.ceil(x + box[2] * k)), Math.min(canvas.height, Math.ceil(y + box[3] * k))];
      const was = last[i];
      last[i] = { at, look };
      if (all || (look === was.look && !at === !was.at)) return;
      for (let spot of [at, was.at]) {
        if (!spot || spot[0] >= spot[2] || spot[1] >= spot[3]) continue;
        for (let j = 0; j < spots.length; ) {
          if (!meet(spot, spots[j])) j++;
          else {
            spot = both(spot, spots.splice(j, 1)[0]);
            j = 0;
          }
        }
        spots.push(spot);
      }
    });
    return spots;
  }
  private repaint(spot: Rect) {
    const { ctx, show, dots } = this, k = this.scale * dots, [l, t, r, b] = spot, down = Math.round(this.top * dots);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(l, t, r - l, b - t);
    ctx.clip();
    ctx.drawImage(this.rooms[show.power ? 0 : 1], l, t + down, r - l, b - t, l, t, r - l, b - t);
    ctx.setTransform(k, 0, 0, k, this.x * dots, (this.y - this.top) * dots);
    use(ctx, show.power);
    paint(show, this.hot, (i) => !!this.last[i].at && meet(this.last[i].at!, spot));
    ctx.restore();
  }
  private mark(key: string, value: string) {
    if (this.root.dataset[key] !== value) this.root.dataset[key] = value;
  }
  step(dt: number) {
    this.left += clamp(dt, 0, 0.5);
    for (; this.left >= 1 / 120; this.left -= 1 / 120) this.show.step(1 / 120);
  }

  /* ---- hands ---- */
  private hands(): (e: HTMLElement) => void {
    const at = (e: PointerEvent): [number, number] => {
      const r = this.canvas.getBoundingClientRect();
      return [(e.clientX - r.left - this.x) / this.scale, (e.clientY - r.top + this.top - this.y) / this.scale];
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
    // By keyboard or a screen reader: a click without a pointer.
    this.plug.addEventListener('click', (e) => {
      if (e.detail || this.calm) return;
      if (this.show.plug.in) this.show.cut('hand');
      else this.show.plugIn('hand');
      answer();
    });
    return (e) => {
      e.addEventListener('pointerdown', down);
      e.addEventListener('pointermove', move);
      e.addEventListener('pointerleave', () => (this.hot = false));
      for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) e.addEventListener(end, up);
    };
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
      scene(show, (w - X) / k);
      ctx.restore();
    });
  };
}
