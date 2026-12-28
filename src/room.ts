// One storey of the building: Ada, Payments, the agent on its trapdoor and the writing on the wall. Sizes
// come from the page's own boxes (style.css), so a resize only has to measure again. One figure moves at a
// time, with a rest after it. All of it runs on the room's own clock, so it can be stopped anywhere and go on.
import { bend, C, clamp, drawTag, ease, el, limb, linear, mix, mixP, out, over, type P, reduced, set, Spring, word } from './draw.ts';
import { Pull } from './pull.ts';

type Coin = { at: P; size: number; hand: 0 | 1 | null; g: Element };
type Tag = { text: string; g: Element };
type Sent = Tag & { from: P; t: number; to: number; held: boolean }; // on its way from the wall to its place above Payments, or there
export type Start =
  | 'before' // nothing paid yet
  | 'paid' // Ada has her money, the box is still empty
  | 'done'; // and the box is ticked
/** 'before' in the opening scene: nobody has paid Ada and nothing has a number. */

/** Every request gets its own number, or the number of the order. */
const NUMBER = { request: (n: number) => `No. ${n}`, order: (_: number, order = 'A-2000') => order };

export function createRoom(root: HTMLElement, opts: { numbers?: 'request' | 'order'; order?: string; start: Start }) {
  const svg = root.querySelector('svg')!;
  const lines = [...root.querySelectorAll<HTMLElement>('.wall')]; // the second one is there once Ada has asked again
  const q = (s: string) => root.querySelector(s)!.getBoundingClientRect();
  const lever = root.querySelector<HTMLButtonElement>('.lever'); // only where there is one does the floor open
  const plugButton = root.querySelector<HTMLElement>('.plug');
  const bubble = root.querySelector<HTMLElement>('.bubble');
  const L = { w: 0, h: 0, floor: 0, x: 0, half: 0, H: 1, ada: 0, pay: [0, 0] as P, lever: 0, knob: 0, boxes: [] as { x: number; y: number; s: number }[], small: false };

  // ---- parts, back to front
  const uid = root.id;
  const clipRect = el(el(el(svg, 'defs'), 'clipPath', { id: `${uid}-open` }), 'path');
  const boxes = lines.map(() => el(svg, 'path', { fill: 'none', stroke: C.ink, 'stroke-linejoin': 'round' }));
  const marks = lines.map(() => el(svg, 'path', { fill: 'none', stroke: C.blue, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 2' }));
  const ticks = lines.map((_, i): number => (!i && opts.start === 'done' ? 1 : 0)); // how much of each tick is there
  const heapG = el(svg, 'g');
  const ropeG = el(svg, 'g');
  const payG = el(svg, 'g');
  const behindG = el(svg, 'g'); // a coin on its way to her far hand
  const adaG = el(svg, 'g');
  const noteG = el(svg, 'g');
  const agentG = el(svg, 'g', { 'clip-path': `url(#${uid}-open)` });
  const tile = el(svg, 'g');
  const trayG = el(svg, 'g');
  const boardG = el(svg, 'g');
  const aboveFloor = el(el(svg.querySelector('defs')!, 'clipPath', { id: `${uid}-above` }), 'path');
  const leverG = el(svg, 'g', { visibility: lever ? 'visible' : 'hidden', 'clip-path': `url(#${uid}-above)` }); // in front of the agent's arm
  const pole = el(leverG, 'path', { stroke: C.ink, 'stroke-linecap': 'round' });
  const foot = el(leverG, 'path', { fill: C.ink });
  const knob = el(leverG, 'circle', { stroke: C.red });
  const pullWord = word(leverG, 'PULL', C.cream);
  const coinG = el(svg, 'g');
  const floorL = el(svg, 'path', { stroke: C.ink });
  const doorL = el(svg, 'path', { stroke: C.ink });
  const doorR = el(svg, 'path', { stroke: C.ink });

  const eye = (g: Element) => [el(g, 'ellipse', { fill: C.cream }), el(g, 'circle', { fill: C.ink })];
  const face = (x: number, y: number, r: number, gap: number, look: P, parts: Element[][]) =>
    parts.forEach(([white, dot], i) => {
      const ex = x + (i ? 1 : -1) * gap;
      set(white, { cx: ex, cy: y, rx: r, ry: r * 1.16 });
      set(dot, { cx: ex + look[0] * r * 0.42, cy: y + look[1] * r * 0.5, r: r * 0.5 });
    });

  const pay = { mouth: 0, asleep: 0, look: [0, 0.1] as P };
  const socket = el(payG, 'path', { fill: C.cream, stroke: C.ink });
  const cable = el(payG, 'path', { fill: 'none', stroke: C.ink, 'stroke-linecap': 'round' });
  const plug = el(payG, 'path', { fill: C.red });
  const payBody = el(payG, 'path', { fill: C.ink });
  const payEyes = [eye(payG), eye(payG)];
  const payLids = [0, 1].map(() => el(payG, 'path', { fill: C.red }));
  const payShut = el(payG, 'path', { fill: 'none', stroke: C.cream, 'stroke-linecap': 'round' });
  const payMouth = el(payG, 'rect', { fill: C.pink });
  const paySays = word(payG, '', C.ink);
  const payName = word(payG, 'PAYMENTS', C.cream);

  // The agent. Hands are in body heights from its feet, unless they hold on to something in the room.
  const WAITING = 0.47; // Ada's mouth when she has no money yet: a straight line
  const REST = { left: [-0.3, -0.18] as P, right: [0.3, -0.18] as P };
  const A = { on: true, x: 0, y: 0, rot: 0, sx: 1, sy: 1, look: [0, 0] as P, wide: 1, mouth: 0.4, step: 0, brush: 0, ...REST, touch: null as P | null, grip: null as P | null };
  const limbs = [0, 1].map(() => el(agentG, 'path', { fill: 'none', stroke: C.blue, 'stroke-linecap': 'round' }));
  const brush = el(agentG, 'path', { stroke: C.ink, 'stroke-linecap': 'round' });
  const body = el(agentG, 'g');
  const legs = [0, 1].map(() => el(body, 'path', { fill: C.ink }));
  const torso = el(body, 'path', { fill: C.blue });
  const chest = word(body, 'AGENT', C.cream);
  const agentEyes = [eye(body), eye(body)];
  const agentMouth = el(body, 'path', { fill: 'none', stroke: C.cream, 'stroke-linecap': 'round' });
  const hands = [0, 1].map(() => [new Spring(0, 520, 34), new Spring(0, 520, 34)]);
  let handsLoose = false; // false: put them straight where they belong

  const Ada = { joy: 0, sad: 0, lift: [0, 0], look: [1, -0.1] as P };
  const dip = [new Spring(0, 260, 15), new Spring(0, 260, 15)]; // the weight of a coin in each hand
  const adaArms = [0, 1].map(() => el(adaG, 'path', { fill: 'none', stroke: C.red, 'stroke-linecap': 'round' }));
  const adaBun = el(adaG, 'circle', { fill: C.ink });
  const adaBody = el(adaG, 'path', { fill: C.red });
  const adaHair = el(adaG, 'path', { fill: C.ink });
  const adaEyes = [eye(adaG), eye(adaG)];
  const adaMouth = el(adaG, 'path', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const adaName = word(adaG, 'ADA', C.cream);

  // The tray where an order waits for a person, let down from the ceiling when it is needed
  const trayRope = el(ropeG, 'path', { fill: 'none', stroke: C.ink, 'stroke-linejoin': 'round' });
  const trayBox = el(trayG, 'path', { fill: C.ink });
  const trayName = ['FOR A', 'PERSON'].map((t) => word(trayG, t, C.cream));
  el(tile, 'path', { fill: C.cream, stroke: C.ink, 'stroke-width': 0.05, d: 'M-.5-.29H.5V.29H-.5Z' });
  set(word(tile, 'ADA $32', C.ink), { y: -0.02, 'font-size': 0.165 });

  const S = { door: 0, sunk: 0, tray: 0, heap: 0, heapHop: 0, tile: 0, tiled: 0, bubble: 1 };
  let coins: Coin[] = [];
  let board: Sent[] = []; // the numbers Payments has paid, above its head
  let notes: Tag[] = []; // the number of each request, beside its line on the wall
  let pull = null as Pull | null;

  function measure() {
    const r = root.getBoundingClientRect();
    const was = { w: L.w, floor: L.floor }, [gl, gr] = [q('.ground.left'), q('.ground.right')];
    // WebKit can ask before the boxes have their places.
    if (gr.left <= gl.right) return;
    L.w = r.width;
    L.h = r.height;
    L.floor = gl.top - r.top;
    L.x = (gl.right + gr.left) / 2 - r.left;
    L.half = (gr.left - gl.right) / 2;
    L.H = L.half / 0.3;
    L.small = L.H > L.w * 0.25;
    L.ada = L.small ? L.H * 0.52 : L.w * 0.137;
    L.boxes = lines.map((l) => ((b) => ({ x: b.left - r.left, y: b.top - r.top, s: b.width }))(l.querySelector('.box')!.getBoundingClientRect()));
    // On a phone Payments hangs above the other two, so that nothing has to cross a face or a name.
    const between = (a: number, b: number) => (L.ada + L.H * a + L.x - L.H * b) / 2;
    // It has to stay below a second line on the wall, and leave room for the numbers above it.
    const wallEnds = lines.length > 1 && lines[1].offsetLeft < L.w * 0.3 ? L.boxes[1].y + L.boxes[1].s : 0;
    // Where the tray comes down, it needs its place beside Payments.
    const beside = plugButton ? L.boxes[0].x + L.boxes[0].s * 1.175 - L.H * 0.55 : Infinity;
    L.pay = L.small ? [Math.min(beside, Math.max(between(0.31, 0.2), L.ada + L.H * 0.68)), Math.max(L.floor - L.H * 1.3, wallEnds + L.H * 0.5)] : [L.w * 0.335, L.floor - L.H * 0.72];
    L.lever = L.small ? between(0.42, 0.33) : L.w * 0.462;
    L.knob = L.small ? Math.max(26, L.H * 0.14) : L.H * 0.17;
    if (!busy) {
      A.x = L.x;
      if (A.grip) A.grip = boxHand();
    } else if (was.w) {
      // Stopped halfway: whatever is held in mid-air keeps its place in the picture.
      const move = ([x, y]: P): P => [(x / was.w) * L.w, (y / was.floor) * L.floor];
      A.x = move([A.x, 0])[0];
      if (A.touch) A.touch = move(A.touch);
      if (A.grip) A.grip = move(A.grip);
      for (const c of coins) c.at = move(c.at);
    }
    handsLoose = false;
    svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
    if (lever) {
      Object.assign(lever.style, { left: `${L.lever - L.knob}px`, top: `${L.floor - leverLength() - L.knob}px`, width: `${L.knob * 2}px`, height: `${leverLength() + L.knob}px` });
      lever.style.setProperty('--knob', `${L.knob * 2}px`);
    }
    if (bubble) Object.assign(bubble.style, { left: `${L.ada}px`, top: `${L.floor - L.H * 1.13}px` });
    if (plugButton) Object.assign(plugButton.style, { left: `${socketAt()[0]}px`, top: `${socketAt()[1]}px` });
    settle(0);
    draw();
  }
  const leverLength = () => L.H * (L.small ? 0.46 : 0.58);
  const coinR = () => L.H * (L.small ? 0.16 : 0.185);
  const palm = (i: number): P => {
    const u = L.H, up = clamp(Ada.lift[i]), dir = i ? 1 : -1;
    return [L.ada + dir * u * mix(L.small ? 0.35 : 0.42, L.small ? 0.355 : 0.4, up), L.floor - u * mix(0.3, 0.74, up) + dip[i].x * u];
  };
  const inPalm = (i: number): P => ((p) => [p[0], p[1] - coinR() * 0.75] as P)(palm(i));
  const mouthAt = (): P => [L.pay[0], L.pay[1] + L.H * 0.05];
  const TAG = 0.37; // how wide a tag is, in body heights
  // Where a second number may come, the first leaves room for it.
  const pair = opts.numbers === 'request' && opts.start === 'done';
  const boardAt = (i: number): P => [L.pay[0] + (pair ? (i * 0.4 - (L.small ? 0.05 : 0.12)) * L.H : 0), L.pay[1] - L.H * 0.45];
  const socketAt = (): P => [L.pay[0] - L.H * 0.2, L.pay[1] - L.H * 0.42];
  const payDoorstep = (): P => [L.pay[0] + L.H * (L.small ? 0.24 : 0.33), L.pay[1] + L.H * (L.small ? 0.29 : 0.06)];
  const tickPath = (i: number): P[] => ((b) => [[b.x + b.s * 0.2, b.y + b.s * 0.5], [b.x + b.s * 0.45, b.y + b.s * 0.78], [b.x + b.s * 1.12, b.y - b.s * 0.16]] as P[])(L.boxes[i]);
  /** The hand below the tip of its brush, which starts where the tick does. */
  const holdBrush = ([x, y]: P): P => [x + L.H * 0.07, y + L.H * 0.1];
  const boxHand = (i = 0) => holdBrush(tickPath(i)[0]);
  const noteAt = (i: number): P => ((b) => [b.x + b.s * 1.35 + noteSize() / 2, b.y + b.s * 0.5 - noteSize() * 0.23] as P)(L.boxes[i]);
  const noteSize = () => ((b) => Math.min(b.s * 2.6, L.w - 6 - (b.x + b.s * 1.35)))(L.boxes[0]);
  // Between Payments and the agent. On a phone over the agent's head, its string between the box and the number.
  const trayAt = (): P => {
    const b = L.boxes[0], [x, y] = L.small ? [b.x + b.s * 1.175, L.floor - L.H * 1.26] : [L.pay[0] + L.H * 0.57, L.floor - L.H * 0.62];
    return [x, mix(-L.H * 0.3, y, S.tray)];
  };
  /** Where a hand holds a number, by the number's place and size, and the way there: off the wall first, then across. */
  const holdAt = ([x, y]: P, size: number): P => [x + size * 0.36, y + size * 0.36];
  const wayOf = (n: Sent, t: number): P => {
    const to = boardAt(n.to), corner: P = [n.from[0], Math.max(to[1], n.from[1] + noteSize() * 0.95)];
    return mixP(mixP(n.from, corner, t), mixP(corner, to, t), t);
  };
  const sizeOf = (n: Sent) => mix(noteSize(), L.H * TAG, n.t);
  const shoulder = (side: number): P => [A.x + side * 0.3 * L.H, L.floor - 0.18 * L.H];
  const toPage = ([hx, hy]: P): P => {
    const rad = (A.rot * Math.PI) / 180, [X, Y] = [hx * L.H * A.sx, hy * L.H * A.sy];
    return [A.x + X * Math.cos(rad) - Y * Math.sin(rad), A.y + L.floor + X * Math.sin(rad) + Y * Math.cos(rad)];
  };

  const seen = { ada: [1, -0.1] as P, pay: [0, 0.1] as P, agent: [0, 0] as P };
  /** Lets everything with weight move on by dt seconds. True while there is something left to see. */
  function settle(dt: number) {
    let moving = false;
    if (pull && (!frozen || pull.byHand)) {
      moving = pull.p.step(dt);
      if (!moving && !pull.held) pull.byHand = false;
    }
    if (frozen) return moving;
    for (const s of dip) moving = s.step(dt) || moving;
    [A.touch, A.grip].forEach((hold, i) => {
      const to = hold ?? toPage(i ? A.right : A.left);
      hands[i].forEach((s, axis) => {
        s.target = to[axis];
        if (handsLoose) moving = s.step(dt, 0.15) || moving;
        else s.snap(to[axis]);
      });
    });
    handsLoose = true;
    const k = dt && !reduced() ? 1 - Math.exp(-dt * 16) : 1;
    for (const [now, to] of [[seen.ada, Ada.look], [seen.pay, pay.look], [seen.agent, A.look]])
      for (const i of [0, 1] as const) {
        now[i] = mix(now[i], to[i], k);
        if (Math.abs(now[i] - to[i]) > 0.01) moving = true;
        else now[i] = to[i];
      }
    return moving;
  }

  function draw() {
    if (!L.w) return;
    const u = L.H, line = Math.max(7, u * 0.035), fy = L.floor + line / 2;
    if (bubble) Object.assign(bubble.style, { transform: `translate(-50%, -100%) scale(${S.bubble})`, visibility: S.bubble > 0.01 ? 'visible' : 'hidden' });
    drawLever();

    if (lever) {
      set(floorL, { d: `M0 ${fy}H${L.x - L.half}M${L.x + L.half} ${fy}H${L.w}`, 'stroke-width': line });
      const sw = Math.max(S.door, held() * 0.28) * 1.5, leaf = L.half - 1.5;
      set(doorL, { d: `M${L.x - L.half} ${fy}l${Math.cos(sw) * leaf} ${Math.sin(sw) * leaf}`, 'stroke-width': line });
      set(doorR, { d: `M${L.x + L.half} ${fy}l${-Math.cos(sw) * leaf} ${Math.sin(sw) * leaf}`, 'stroke-width': line });
    } else set(floorL, { d: `M0 ${fy}H${L.w}`, 'stroke-width': line });
    set(clipRect, { d: `M0 ${-u}H${L.w}V${L.floor + 1}H${L.x + L.half}V${L.h}H${L.x - L.half}V${L.floor + 1}H0Z` });

    // the boxes on the wall, with the number of each request
    const second = notes.length > 1;
    L.boxes.forEach((b, i) => {
      const bw = b.s * 0.11, on = !i || second ? 'visible' : 'hidden';
      lines[i].style.visibility = on;
      set(boxes[i], { d: `M${b.x + bw / 2} ${b.y + bw / 2}h${b.s - bw}v${b.s - bw}h${bw - b.s}z`, 'stroke-width': bw, visibility: on });
      set(marks[i], { d: `M${tickPath(i).join('L')}`, 'stroke-width': bw * 1.7, 'stroke-dashoffset': 1 - ticks[i], visibility: ticks[i] ? on : 'hidden' });
    });
    notes.forEach((n, i) => set(n.g, { transform: `translate(${noteAt(i)}) scale(${noteSize()})` }));

    drawPayments();
    drawAda();
    drawTray();
    drawAgent();

    // agents dropped here, feet up on the hatch below
    while (heapG.childElementCount < Math.min(S.heap, 6)) {
      const g = el(heapG, 'g');
      el(g, 'path', { fill: C.blue, d: 'M-.2 1V.13a.2 .14 0 0 1 .4 0V1z' });
      el(g, 'path', { fill: C.ink, d: 'M-.17 .06v-.1a.075 .075 0 0 1 .15 0v.1zM.02 .06v-.1a.075 .075 0 0 1 .15 0v.1z' });
    }
    [...heapG.children].forEach((g, i, all) => {
      const y = L.h - u * (0.1 + 0.05 * i) - (i === all.length - 1 ? S.heapHop * u * 0.12 : 0);
      set(g, { transform: `translate(${L.x + [0, -0.07, 0.07][i % 3] * u} ${y}) rotate(${[7, -13, 16][i % 3]}) scale(${u * 0.88})` });
    });
    for (const c of coins) set(c.g, { transform: `translate(${c.hand === null ? c.at : inPalm(c.hand)}) scale(${coinR() * c.size})` });
  }

  /** How far the visitor has pulled by now. The trapdoor and the plug follow the hand, and go back with it. */
  const held = () => (pull ? clamp(pull.p.x) : 0);
  function drawLever() {
    if (!lever) return;
    const u = L.H, a = held() * (L.small ? 0.3 : 0.68), len = leverLength(), r = L.knob;
    const tip: P = [L.lever + Math.sin(a) * len * 0.9, L.floor - Math.cos(a) * len];
    // Once used it sinks into the floor, out of the agent's way.
    set(aboveFloor, { d: `M0 0H${L.w}V${L.floor}H0Z` });
    for (const e of [pole, foot, knob, pullWord]) set(e, { transform: `translate(0 ${S.sunk * (len + r + 4)})` });
    set(pole, { d: `M${L.lever} ${L.floor}L${tip}`, 'stroke-width': u * 0.05 });
    set(foot, { d: `M${L.lever - u * 0.13} ${L.floor + 1}a${u * 0.13} ${u * 0.13} 0 0 1 ${u * 0.26} 0z` });
    set(knob, { cx: tip[0], cy: tip[1], r: r * 0.95, 'stroke-width': r * 0.1, stroke: lever.disabled ? C.ink : C.red, fill: lever.disabled ? C.ink : C.red });
    set(pullWord, { x: tip[0], y: tip[1] + r * 0.17, 'font-size': r * 0.48, opacity: lever.disabled ? 0 : 1 });
  }

  function drawPayments() {
    const u = L.H, w = u * (L.small ? 0.285 : 0.31), h = u * 0.25, tired = pay.asleep;
    const [x, y] = L.pay, top = y - h;
    set(payBody, { d: `M${x - w} ${y + h}V${top + h * 0.75}Q${x - w} ${top} ${x - w * 0.42} ${top}H${x + w * 0.42}Q${x + w} ${top} ${x + w} ${top + h * 0.75}V${y + h}Z` });
    if (plugButton) {
      plugButton.querySelector('span')!.style.visibility = pay.asleep > 0.1 ? 'hidden' : 'visible';
      // The plug sits in the wall above until somebody pulls it; then it hangs down at the side.
      const [sx, sy] = socketAt(), hang = x - w - u * 0.09, off = Math.max(clamp(pay.asleep), held() * 0.3);
      const [px, py] = [mix(sx, hang, off), mix(sy, y + h * (L.small ? 0.9 : 0.25), off)];
      set(socket, { d: `M${sx - u * 0.095} ${sy - u * 0.11}h${u * 0.19}v${u * 0.13}h${-u * 0.19}z`, 'stroke-width': u * 0.018 });
      set(cable, { d: `M${x - u * 0.06} ${top + 2}C${x - u * 0.06} ${top - u * 0.12} ${mix(px, hang, off)} ${mix(top - u * 0.02, top - u * 0.2, off)} ${px} ${py + (off < 0.5 ? u * 0.1 : -u * 0.1)}`, 'stroke-width': u * 0.022 });
      set(plug, { transform: `translate(${px} ${py}) rotate(${180 * off}) scale(${u})`, d: 'M-.085-.02H.085V.08Q.085 .15 0 .15-.085 .15-.085 .08ZM-.05-.08H-.02V0H-.05ZM.02-.08H.05V0H.02Z' });
    }
    const r = u * 0.062, ey = top + u * 0.125, shut = tired > 0.85;
    face(x, ey, r, u * 0.1, seen.pay, payEyes);
    payLids.forEach((lid, i) => {
      // Never more than half awake.
      const ex = x + (i ? 1 : -1) * u * 0.1, R = r * 1.3, cut = mix(-0.25, 0.96, tired) * R, wide = Math.sqrt(R * R - cut * cut);
      set(lid, { d: `M${ex - wide} ${ey + cut}A${R} ${R} 0 ${cut > 0 ? 1 : 0} 1 ${ex + wide} ${ey + cut}Z` });
    });
    set(payShut, { d: [-1, 1].map((s) => `M${x + s * u * 0.1 - r} ${ey}q${r} ${r * 0.9} ${r * 2} 0`).join(''), 'stroke-width': u * 0.02, opacity: shut ? 1 : 0 });
    for (const e of [...payLids, ...payEyes.flat()]) e.setAttribute('visibility', shut ? 'hidden' : 'visible');
    const open = clamp(pay.mouth, 0, 1.2), mh = Math.max(u * 0.016, open * u * 0.155);
    set(payMouth, { x: x - w * 0.74, y: y + u * 0.055 - mh / 2, width: w * 1.48, height: mh, rx: Math.min(mh / 2, u * 0.03) });
    set(paySays, { x, y: y + u * 0.099, 'font-size': u * 0.125, opacity: open > 0.7 ? 1 : 0 });
    set(payName, { x, y: y + u * 0.212, 'font-size': u * (L.small ? 0.058 : 0.063) });
    for (const n of board) {
      const size = sizeOf(n), [hx, hy] = hands[1];
      const at: P = n.held ? [hx.x - size * 0.36, hy.x - size * 0.36] : wayOf(n, n.t);
      set(n.g, { transform: `translate(${at}) scale(${size})` });
    }
  }

  function drawAda() {
    const u = L.H, x = L.ada, y = L.floor, w = u * 0.3, r = w * 0.7, sink = (dip[0].x + dip[1].x) * u * 0.3, top = y - u * 0.93 + sink;
    [0, 1].forEach((i) => {
      const dir = i ? 1 : -1, lift = clamp(Ada.lift[i]);
      set(adaArms[i], { d: limb([x + dir * w * 0.72, y - u * 0.5 + sink], palm(i), u * mix(L.small ? 0.36 : 0.6, L.small ? 0.4 : 0.46, lift), -dir * mix(1, -1, lift)), 'stroke-width': u * 0.085 });
    });
    set(adaBun, { cx: x - u * 0.02, cy: top - u * 0.05, r: u * 0.085 });
    set(adaBody, { d: `M${x - w} ${y}C${x - w} ${y - u * 0.35} ${x - r} ${y - u * 0.4} ${x - r} ${top + w * 0.72}A${r} ${w * 0.72} 0 0 1 ${x + r} ${top + w * 0.72}C${x + r} ${y - u * 0.4} ${x + w} ${y - u * 0.35} ${x + w} ${y}Z` });
    set(adaHair, { d: `M${x - w * 0.72} ${top + w * 0.8}A${w * 0.72} ${w * 0.8} 0 0 1 ${x + w * 0.72} ${top + w * 0.8}Q${x + w * 0.5} ${top + w * 0.3} ${x - w * 0.1} ${top + w * 0.42}Q${x - w * 0.5} ${top + w * 0.5} ${x - w * 0.72} ${top + w * 0.8}Z` });
    face(x + seen.ada[0] * u * 0.012, top + u * 0.26, u * (0.045 + 0.014 * Ada.joy), w * 0.27, seen.ada, adaEyes);
    const laugh = Ada.joy > 0.5, m = u * mix(0.04, 0.075, Ada.joy), my = top + u * (0.36 + Ada.sad * 0.03);
    set(adaMouth, { d: `M${x - m} ${my}Q${x} ${my + m * mix(mix(0.9, -1, Ada.sad), 2.6, Ada.joy)} ${x + m} ${my}${laugh ? 'Z' : ''}`, fill: laugh ? C.ink : 'none', stroke: laugh ? C.ink : C.cream, 'stroke-width': u * 0.018 });
    set(adaName, { x, y: y - u * 0.16, 'font-size': u * 0.12 });
  }

  /** From the hand that holds the order to the middle of the order. */
  const inHand = (): P => [L.H * (L.small ? 0.04 : -0.06), -L.H * 0.03];
  function drawTray() {
    for (const g of [ropeG, trayG]) g.setAttribute('visibility', S.tray > 0.01 ? 'visible' : 'hidden');
    tile.setAttribute('visibility', S.tile > 0.01 ? 'visible' : 'hidden');
    if (!plugButton) return;
    const u = L.H, [x, y] = trayAt(), w = u * 0.22;
    set(trayRope, { d: `M${x} -4V${y - u * 0.26}L${x - w} ${y}M${x} ${y - u * 0.26}L${x + w} ${y}`, 'stroke-width': Math.max(3, u * 0.016) });
    set(trayBox, { d: `M${x - w} ${y}H${x + w}L${x + w * 0.93} ${y + u * 0.2}H${x - w * 0.93}Z` });
    trayName.forEach((t, i) => set(t, { x, y: y + u * (0.082 + i * 0.079), 'font-size': u * 0.061 }));
    const [hx, hy] = hands[L.small ? 1 : 0], [dx, dy] = inHand();
    set(tile, { transform: `translate(${S.tiled ? [x, y - u * 0.075] : [hx.x + dx, hy.x + dy]}) scale(${Math.max(0.001, S.tile) * u * (L.small ? 0.3 : 0.34)})` });
  }

  function drawAgent() {
    agentG.setAttribute('visibility', A.on ? 'visible' : 'hidden');
    if (!A.on) return;
    const u = L.H, w = u * 0.21, worry = lever ? held() * (1 - S.door) : 0, bob = Math.abs(Math.sin(A.step * Math.PI)) * u * 0.03;
    set(body, { transform: `translate(${A.x} ${A.y + L.floor - bob}) rotate(${A.rot}) scale(${A.sx} ${A.sy})` });
    const step = Math.sin(A.step * Math.PI) * u * 0.05;
    legs.forEach((l, i) => set(l, { d: `M${(i ? 1 : -1) * w * 0.45 - w * 0.36} ${bob - Math.max(0, i ? step : -step)}v${-u * 0.1}h${w * 0.72}v${u * 0.1}z` }));
    const top = -u * 0.985;
    set(torso, { d: `M${-w} ${-u * 0.055}V${top + w}A${w} ${w} 0 0 1 ${w} ${top + w}V${-u * 0.055}Z` });
    set(chest, { y: -u * 0.26, 'font-size': u * 0.074 });
    const wide = Math.max(A.wide, 1 + worry * 0.35), look: P = worry > 0.15 ? [0, worry] : seen.agent;
    face(look[0] * u * 0.03, top + u * 0.25 + look[1] * u * 0.028, u * 0.058 * wide, u * 0.078, look, agentEyes);
    const mw = u * 0.04, my = top + u * 0.375, open = worry > 0.5 ? -0.7 : A.mouth;
    set(agentMouth, { d: open < 0 ? `M${-mw * 0.6} ${my}a${mw * 0.6} ${-mw * open} 0 1 0 ${mw * 1.2} 0a${mw * 0.6} ${-mw * open} 0 1 0 ${-mw * 1.2} 0` : `M${-mw} ${my}Q0 ${my + mw * 1.8 * open} ${mw} ${my}`, 'stroke-width': u * 0.018 });
    const [hl, hr] = hands.map(([x, y]) => [x.x, y.x] as P);
    const [sl, sr] = [toPage([-0.17, -0.47]), toPage([0.17, -0.47])];
    // Arms hang when the hand is low and arch when it is up, over the lever while that stands there. The right one goes over the head to the other side,
    // flat enough to stay clear of the writing.
    const up = (a: P, h: P) => clamp((a[1] - h[1]) / (u * 0.2));
    const far = (a: P, h: P, hold: P | null, slack: number) => Math.max(u * 0.42, hold ? Math.hypot(h[0] - a[0], h[1] - a[1]) * slack : 0);
    set(limbs[0], { d: limb(sl, hl, far(sl, hl, A.touch, lever && !L.small ? mix(1.5, 1.1, S.sunk) : 1.1), L.small ? -1 : mix(-1, 1, up(sl, hl))), 'stroke-width': u * 0.075 });
    const left = (sr[0] - hr[0]) / (u * 0.4);
    const elbow = bend(sr, hr, far(sr, hr, A.grip, left > 0 ? mix(1.04, 1.17, clamp(left)) : A.brush && notes.length < 2 ? 1.1 : 1.04), mix(1, clamp(left, -1, 1), up(sr, hr)));
    let [c1, c2] = [mixP(sr, elbow, 2 / 3), mixP(hr, elbow, 2 / 3)];
    if (L.small && A.grip) {
      // On a phone the wall is right above, so it goes round the side of the head first.
      const k = clamp((sr[1] - hr[1]) / (u * 0.4));
      [c1, c2] = [mixP(c1, [A.x + u * 0.46, sr[1] - u * 0.06], k), mixP(c2, [A.x + u * 0.4, mix(sr[1], hr[1], 0.75)], k)];
    }
    set(limbs[1], { d: `M${sr}C${c1} ${c2} ${hr}`, 'stroke-width': u * 0.075 });
    set(brush, { d: `M${hr[0]} ${hr[1]}l${-u * 0.07} ${-u * 0.1}`, 'stroke-width': u * 0.04, opacity: A.brush > 0.5 ? 1 : 0 });
  }

  // ---- time
  let busy = 0, last = 0, running = false;
  let frozen = false; // stopped where it is
  let rate = 1;
  let instant = false; // no time passes: only the end counts
  const live = new Set<(ms: number) => void>();
  function frame(now: number) {
    // After a long wait (a slow machine, a tab that comes back) the story goes on, it doesn't jump.
    const dt = clamp((now - last) / 1000, 0.001, 0.2);
    last = now;
    if (!frozen) for (const f of [...live]) f(dt * 1000 * rate);
    // Small steps keep the stiff springs steady on slow frames.
    const steps = Math.ceil(dt / 0.012);
    let moving = false;
    for (let i = 0; i < steps; i++) moving = settle(dt / steps);
    draw();
    if ((live.size && !frozen) || moving) requestAnimationFrame(frame);
    else running = false;
  }
  function wake() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  /** Runs f from 0 to 1. */
  function tween(ms: number, f: (t: number) => void, curve = ease): Promise<void> {
    if (instant || reduced()) {
      f(1);
      return pause(Math.min(ms, 380));
    }
    return onClock(ms, (t) => f(curve(t)));
  }
  /** A rest, so that the eye can follow. */
  const pause = (ms: number) => (instant ? Promise.resolve() : onClock(ms));
  function onClock(ms: number, f?: (t: number) => void) {
    busy++;
    return new Promise<void>((done) => {
      let at = 0;
      const run = (step: number) => {
        at += step;
        f?.(clamp(at / ms));
        if (at < ms) return;
        live.delete(run);
        busy--;
        done();
      };
      live.add(run);
      wake();
    });
  }
  /** Moves any of the agent's numbers and pairs to new values together. */
  function pose(ms: number, to: Partial<typeof A>, curve = ease) {
    const from = { ...A } as Record<string, any>;
    return tween(ms, (t) => {
      for (const k in to) {
        const [a, b] = [from[k], (to as Record<string, any>)[k]];
        (A as Record<string, any>)[k] = typeof b === 'number' ? mix(a, b, t) : Array.isArray(b) && Array.isArray(a) ? mixP(a as P, b as P, t) : b;
      }
    }, curve);
  }
  const letGo = () => {
    // From here the hands are the body's again, starting where they were.
    if (A.touch) A.left = [(A.touch[0] - A.x) / L.H, (A.touch[1] - L.floor) / L.H];
    if (A.grip) A.right = [(A.grip[0] - A.x) / L.H, (A.grip[1] - L.floor) / L.H];
    A.touch = A.grip = null;
  };

  function newCoin(): Coin {
    const g = el(coinG, 'g');
    el(g, 'circle', { r: 1, fill: C.yellow, stroke: C.ink, 'stroke-width': 0.075 });
    set(word(g, '$32', C.ink), { y: 0.2, 'font-size': 0.57 });
    const c: Coin = { at: mouthAt(), size: 1, hand: null, g };
    coins.push(c);
    return c;
  }
  const land = (c: Coin, hand: 0 | 1) => {
    c.hand = hand;
    coinG.append(c.g);
  };
  const drop = (t: Tag | null) => t?.g.remove();
  const newTag = (parent: Element, text: string): Tag => ({ text, g: drawTag(parent, text, text.startsWith('No') ? C.blue : C.red) });
  const request = (n: number) => notes.push(newTag(noteG, NUMBER[opts.numbers!](n, opts.order)));
  const send = (text: string, from: P, to: number, t: number) => {
    const sent: Sent = { ...newTag(boardG, text), from, to, t, held: false };
    board.push(sent);
    return sent;
  };

  const label = () => lines.forEach((l, i) => l.querySelector('.box')!.setAttribute('aria-label', ticks[i] ? 'ticked' : 'not ticked'));
  const room = {
    wake,
    pause,
    paid: () => coins.length,

    /** Stops everything where it is, or lets it go on. */
    hold(on: boolean) {
      if (frozen === on) return;
      frozen = on;
      wake();
    },
    /** Finished and out of view: whatever still swings a little is where it ends. */
    rest() {
      for (const s of dip) s.snap(0);
      measure();
    },
    /** The visitor doesn't want to wait for this part. */
    hurry: (on: boolean) => void (rate = on ? 6 : 1),
    /** Straight to how the story ends. */
    async finish(story: () => Promise<unknown>) {
      instant = true;
      await story();
      instant = false;
      measure();
    },

    /** From wherever it was stopped to where a story begins. What was going on is forgotten. */
    async reset(start: Start) {
      live.clear();
      busy = 0;
      frozen = false;
      rate = 1;
      const kept = start === 'before' ? 0 : 1;
      notes.splice(1).forEach(drop);
      board.splice(opts.numbers ? kept : 0).forEach(drop);
      for (const n of board) Object.assign(n, { t: 1, held: false });
      paySays.textContent = '';
      if (coins.length < kept) newCoin().size = 0;
      const all = coins.map((c, i) => ({ c, size: c.size, from: c.hand === null ? c.at : inPalm(c.hand), stays: i < kept }));
      for (const { c, from } of all) Object.assign(c, { hand: null, at: from });
      // Whoever fell comes in again; whoever is on the way just goes on.
      if (!A.on || A.y > 1) Object.assign(A, { on: true, y: 0, x: L.w + L.H * 0.3, ...REST, touch: null, grip: null, sx: 1, sy: 1, wide: 1, mouth: 0.4, rot: 0 }), (handsLoose = false);
      const walks = Math.abs(A.x - L.x) > 2, writes = start === 'paid';
      letGo();
      const [s, a, p, ada, drawn] = [{ ...S }, { ...A }, { ...pay }, { ...Ada, lift: [...Ada.lift] }, [...ticks]];
      Object.assign(A, { brush: writes ? 1 : 0 });
      const hand = toPage(a.right);
      await tween(walks ? 520 : 340, (t) => {
        Object.assign(S, { door: s.door * (1 - t), heapHop: 0, tile: s.tile * (1 - t), tray: s.tray * (1 - t), sunk: s.sunk * (1 - t), bubble: mix(s.bubble, 1, t) });
        Object.assign(A, { x: mix(a.x, L.x, t), step: walks ? t * 4 : 0, rot: mix(a.rot, writes ? 3 : 0, t), sx: mix(a.sx, 1, t), sy: mix(a.sy, 1, t), wide: mix(a.wide, 1, t), mouth: mix(a.mouth, 0.4, t), left: mixP(a.left, REST.left, t), look: mixP(a.look, writes ? [0.9, -1] : [0, 0], t) });
        drawn.forEach((v, i) => (ticks[i] = mix(v, !i && start === 'done' ? 1 : 0, t)));
        if (writes) A.grip = mixP(hand, boxHand(), t);
        else A.right = mixP(a.right, REST.right, t);
        Object.assign(pay, { mouth: p.mouth * (1 - t), asleep: p.asleep * (1 - t) });
        Object.assign(Ada, { joy: mix(ada.joy, kept * 0.35, t), sad: mix(ada.sad, kept ? 0 : WAITING, t), lift: [mix(ada.lift[0], kept, t), ada.lift[1] * (1 - t)] });
        for (const { c, size, from, stays } of all) {
          c.size = mix(size, stays ? 1 : 0, t);
          if (stays) c.at = mixP(from, inPalm(0), t);
        }
      });
      for (const { c, stays } of all) if (stays) land(c, 0);
        else c.g.remove();
      coins.splice(kept);
      label();
      Object.assign(S, { tiled: 0 });
      A.step = 0;
      if (!writes) A.right = REST.right;
      pay.look = [0, 0.1];
      Ada.look = kept ? [-0.5, -0.6] : [1, -0.1];
      wake();
    },

    /** The one thing to press here moves once, to show that it is the visitor's now. */
    async nudge() {
      if (pull) pull.p.v = lever ? 6 : 9;
      else await tween(420, (t) => (S.bubble = 1 + Math.sin(t * Math.PI) * 0.15), linear);
      wake();
    },
    /** The lever or the plug goes by itself, as if somebody pulled it. */
    async pressItself() {
      if (!pull) return;
      const p = pull.p, far = lever ? 1 : 0.6;
      await tween(420, (t) => ((p.x = p.target = t * far), (p.v = 0)));
      p.target = 0;
    },
    /** Brush up at the empty box. */
    async lift(i = 0) {
      A.grip = shoulder(1);
      A.brush = 1;
      await pose(420, { grip: boxHand(i), look: [0.9, -1], rot: 3 });
    },
    /** Payments has settled it, so the agent ticks the box of this request. */
    async tick() {
      const i = notes.length > 1 ? 1 : 0, [a, b, c] = tickPath(i);
      await pause(700);
      await room.lift(i);
      await tween(320, (t) => {
        ticks[i] = t;
        A.grip = holdBrush(t < 0.25 ? mixP(a, b, t / 0.25) : mixP(b, c, (t - 0.25) / 0.75));
      });
      label();
      await pause(160);
      await pose(360, { grip: shoulder(1), look: [0, 0], rot: 0 });
      Object.assign(A, { grip: null, brush: 0, right: REST.right });
    },
    /** Looks up at the wall, long enough for somebody else to look there too. */
    async read(ms = 320) {
      await pose(200, { look: [0.75, -0.9] });
      await pause(ms);
    },
    async reach() {
      A.touch = shoulder(-1);
      pay.look = [1, L.small ? 0.8 : 0.1];
      await pose(360, { touch: payDoorstep(), look: [-1, L.small ? -0.8 : -0.2], rot: L.small ? 0 : -4 });
      await pause(200);
    },
    async lower() {
      await pose(280, { touch: shoulder(-1), rot: 0, look: [0, 0] });
      Object.assign(A, { touch: null, left: REST.left });
      await pause(160);
    },
    /** Asks Payments for the money. If the request has a number, the agent takes it from the wall and hangs it above
     *  Payments: over the same number, or beside the other one. */
    async ask() {
      if (!opts.numbers) {
        await room.reach();
        return room.lower();
      }
      const i = notes.length - 1, { text } = notes[i], same = board.find((n) => n.text === text);
      A.grip = shoulder(1);
      await pose(380, { grip: holdAt(noteAt(i), noteSize()) });
      await pause(200);
      const n = send(text, noteAt(i), same?.to ?? board.length, 0);
      n.held = true;
      pay.look = [1, -0.6];
      await tween(860, (t) => {
        n.t = t;
        A.grip = holdAt(wayOf(n, t), sizeOf(n));
        A.look = [mix(0.75, -0.9, t), -0.9];
      });
      await pause(260);
      n.held = false;
      if (same) drop(board.pop()!);
      const from = A.grip!, round: P = [A.x + L.H * 0.5, from[1]];
      await tween(420, (t) => {
        A.grip = mixP(mixP(from, round, t), mixP(round, shoulder(1), t), t);
        A.look = [-0.9 * (1 - t), -0.9 * (1 - t)];
      });
      Object.assign(A, { grip: null, right: REST.right });
      await pause(160);
    },
    /** A coin for Ada, and her face with it. The first goes to her far hand, behind her head, the second to the near one. */
    async pay() {
      const i = coins.length ? 1 : 0, c = newCoin();
      if (!i) behindG.append(c.g);
      c.size = 0;
      await tween(180, (t) => (pay.mouth = t));
      await tween(i ? 620 : 780, (t) => {
        Ada.lift[i] = Math.min(1, t * 1.6);
        // Out sideways, small enough for the mouth, so that it doesn't cover any eyes.
        const [from, to] = [mouthAt(), inPalm(i)];
        c.at = [mix(from[0], to[0], t), mix(from[1], to[1], i ? t * t : t)];
        c.size = mix(0.3, 1, Math.min(1, t * 1.5));
      }, linear);
      land(c, i);
      dip[i].v = reduced() ? 0 : 3;
      Ada.look = [i ? 0.6 : -0.5, i ? -0.9 : -0.6];
      const { joy, sad } = Ada;
      await tween(260, (t) => ((Ada.joy = mix(joy, i ? 1 : 0.35, t)), (Ada.sad = sad * (1 - t)), (pay.mouth = 1 - t)));
    },
    /** Payments has paid this number before, and says so. */
    async refuse() {
      pay.look = [0, -1.1];
      await pause(520);
      paySays.textContent = 'PAID';
      pay.look = [1, L.small ? 0.8 : 0.1];
      await tween(260, (t) => (pay.mouth = t));
      await pause(200);
    },
    async drop() {
      await tween(130, (t) => (S.door = t), out);
      letGo();
      // The moment before gravity.
      await pose(130, { look: [0, 1], wide: 1.25, mouth: 0, rot: 0, left: [-0.36, -0.55], right: [0.36, -0.55] }, out);
      await pause(110);
      await pose(110, { look: [0, 0], wide: 1.5, mouth: -1 }, out);
      await pause(170);
      const depth = L.h - L.floor + L.H * 1.3, [l, r] = [A.left, A.right];
      await tween(600, (t) => {
        const k = Math.min(1, t * 4);
        Object.assign(A, { y: depth * t * t, sy: 1 + t * 0.14, sx: 1 - t * 0.1, left: mixP(l, [-0.2, -1.12], k), right: mixP(r, [0.2, -1.12], k) });
      }, linear);
      Object.assign(A, { on: false, brush: 0 });
      S.heap++;
      await tween(300, (t) => (S.heapHop = Math.sin(t * Math.PI)), linear);
      await tween(260, (t) => ((S.door = 1 - t), (S.sunk = t)));
    },
    async enter() {
      Object.assign(A, { on: true, x: L.w + L.H * 0.4, y: 0, rot: 0, sx: 1, sy: 1, wide: 1, mouth: 0.4, look: [-0.9, 0], ...REST, brush: 0, touch: null, grip: null });
      handsLoose = false;
      const from = A.x;
      await tween(L.small ? 480 : 600, (t) => ((A.x = mix(from, L.x, t)), (A.step = t * (L.small ? 3 : 4))), linear);
      A.step = 0;
    },
    /** Ada tries again: there is a second request on the wall, with its number. */
    async adaAsks() {
      Ada.look = [1, -0.2];
      await tween(260, (t) => (S.bubble = 1 + Math.sin(t * Math.PI) * 0.12), linear);
      await pause(260);
      await tween(160, (t) => (S.bubble = 1 - t));
      request(2);
      wake();
      await pause(650);
    },
    async payDown() {
      const from = held() * 0.3;
      await tween(420, (t) => (pay.asleep = Math.max(from, t)));
      await pause(250);
    },
    /** Knocks, waits for an answer, knocks again. */
    async knock() {
      for (let i = 0; i < 2; i++) {
        // From the side, or from below.
        await tween(400, (t) => {
          const off = (1 - Math.abs(Math.sin(t * Math.PI * 2))) * L.H * 0.08, [x, y] = payDoorstep();
          A.touch = L.small ? [x, y + off] : [x + off, y];
        }, linear);
        await pause(300);
      }
    },
    /** A tray comes down, the order goes into it and stays there, and Ada sees that. */
    async leaveOrder() {
      await tween(460, (t) => (S.tray = t));
      await pause(240);
      const hold = L.small ? 'grip' : 'touch', from = shoulder(L.small ? 1 : -1), [x, y] = trayAt(), [dx, dy] = inHand();
      const into: P = [x - dx, y - L.H * 0.075 - dy], over1: P = [into[0], into[1] - L.H * (L.small ? 0.1 : 0.16)];
      A[hold] = from;
      await tween(200, (t) => (S.tile = t), over);
      await pause(200);
      // Up beside the body, then across.
      const corner: P = [L.small ? Math.min(A.x + L.H * 0.4, L.w - L.H * 0.19) : from[0], over1[1] - L.H * (L.small ? 0.14 : 0)];
      await tween(520, (t) => {
        A[hold] = mixP(mixP(from, corner, t), mixP(corner, over1, t), t);
        A.look = [(L.small ? 0.2 : -0.9) * t, -0.9 * t];
      });
      await pose(220, { [hold]: into });
      await pause(120);
      S.tiled = 1;
      await tween(400, (t) => {
        A[hold] = mixP(mixP(into, corner, t), mixP(corner, from, t), t);
        A.look = [A.look[0] * (1 - t), A.look[1] * (1 - t)];
      });
      Object.assign(A, { grip: null, touch: null, ...REST });
      Ada.look = [1, -0.4];
      await tween(260, (t) => (Ada.sad = mix(WAITING, 1, t)));
    },

    /** The lever or the plug. */
    onPull(button: HTMLButtonElement, fire: () => void) {
      pull = new Pull(button, fire, wake);
    },
  };

  if (opts.start === 'before') Ada.sad = WAITING;
  else {
    newCoin().hand = 0;
    Object.assign(Ada, { lift: [1, 0], joy: 0.35, look: [-0.5, -0.6] });
    if (opts.start === 'paid') Object.assign(A, { grip: [0, 0], brush: 1, rot: 3, look: [0.9, -1] }); // measure() puts the hand at the box
  }
  if (opts.numbers) {
    request(1);
    if (opts.start !== 'before') send(notes[0].text, [0, 0], 0, 1);
  }

  new ResizeObserver(measure).observe(root);
  document.fonts.ready.then(measure);
  measure();
  return room;
}
