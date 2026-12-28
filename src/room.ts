// One storey of the building: Ada, Payments, the agent on its trapdoor and the writing on the wall. Sizes
// come from the page's own boxes (style.css), so a resize only has to measure again. One figure moves at a
// time, with a rest after it, and only because the visitor pulled something.
import { C, clamp, drawTag, ease, el, limb, linear, mix, mixP, out, over, type P, reduced, set, sleep, Spring, word } from './draw.ts';
import { Pull } from './pull.ts';

/** Thrown inside the agent's work when the visitor pulls something else. */
export class Stopped extends Error {}
type Coin = { at: P; hand: 0 | 1 | null; g: Element };
type Tag = { text: string; g: Element };
type Board = Tag & { from: P; t: number }; // on its way to the place above Payments, or there
export type Start =
  | 'before' // nothing paid yet
  | 'paid' // Ada has her money, the box is still empty
  | 'done'; // and that job is over, ticked or not

/** Every request gets its own number, or the number of the order. */
const NUMBER = { request: (n: number) => `No. ${n}`, order: () => 'A-2000' };

export function createRoom(root: HTMLElement, opts: { numbers?: 'request' | 'order'; start: Start }) {
  const svg = root.querySelector('svg')!;
  const wall = root.querySelector<HTMLElement>('.wall')!;
  const q = (s: string) => root.querySelector(s)!.getBoundingClientRect();
  const lever = root.querySelector<HTMLElement>('.lever');
  const plugButton = root.querySelector<HTMLElement>('.plug');
  const bubble = root.querySelector<HTMLElement>('.bubble');
  const L = { w: 0, h: 0, floor: 0, x: 0, half: 0, H: 1, ada: 0, pay: [0, 0] as P, lever: 0, knob: 0, box: { x: 0, y: 0, s: 0 }, small: false };

  // ---- parts, back to front
  const uid = root.id;
  const clipRect = el(el(el(svg, 'defs'), 'clipPath', { id: `${uid}-open` }), 'path');
  const box = el(svg, 'path', { fill: 'none', stroke: C.ink, 'stroke-linejoin': 'round' });
  const mark = el(svg, 'path', { fill: 'none', stroke: C.blue, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 2' });
  const asks = word(svg, '?', C.ink);
  const heapG = el(svg, 'g');
  const boardG = el(svg, 'g');
  const payG = el(svg, 'g');
  const adaG = el(svg, 'g');
  const trayG = el(svg, 'g');
  const noteG = el(svg, 'g'); // in front of the tray's rope
  const agentG = el(svg, 'g', { 'clip-path': `url(#${uid}-open)` });
  const tile = el(svg, 'g');
  const trayFront = el(svg, 'g');
  const leverG = el(svg, 'g', { visibility: lever ? 'visible' : 'hidden' }); // in front of the agent's arm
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
  const REST = { left: [-0.3, -0.18] as P, right: [0.3, -0.18] as P };
  const A = { on: true, x: 0, y: 0, rot: 0, sx: 1, sy: 1, look: [0, 0] as P, wide: 1, mouth: 0.4, step: 0, brush: 0, ...REST, touch: null as P | null, grip: null as P | null };
  const limbs = [0, 1].map(() => el(agentG, 'path', { fill: 'none', stroke: C.blue, 'stroke-linecap': 'round' }));
  const brush = el(agentG, 'path', { stroke: C.ink, 'stroke-linecap': 'round' });
  const body = el(agentG, 'g');
  const carryG = el(agentG, 'g');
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
  const trayRope = el(trayG, 'path', { fill: 'none', stroke: C.ink, 'stroke-linejoin': 'round' });
  const trayBox = el(trayFront, 'path', { fill: C.ink });
  const trayName = word(trayFront, 'FOR A PERSON', C.cream);
  el(tile, 'path', { fill: C.cream, stroke: C.ink, 'stroke-width': 0.05, d: 'M-.5-.29H.5V.29H-.5Z' });
  set(word(tile, 'ADA $32', C.ink), { y: 0.02, 'font-size': 0.19 });

  const S = { door: 0, tick: 0, asks: 0, heap: 0, heapHop: 0, glow: 0, note: 0, writing: 1, tray: 0, tile: 0, tiled: 0, bubble: 1 };
  let coins: Coin[] = [];
  let board: Board[] = []; // the numbers Payments has paid, above its head
  let note = null as Tag | null; // the number as the agent wrote it on the wall
  let carry = null as (Tag & { from: P; t: number }) | null; // and the copy it takes along
  let requests = 0;
  let pull = null as Pull | null;
  let quiet = false; // the lever has had its turn
  let boxSays = '';

  function measure() {
    const r = root.getBoundingClientRect();
    const [gl, gr, b] = [q('.ground.left'), q('.ground.right'), q('.wall .box')];
    // WebKit can ask before the boxes have their places.
    if (gr.left <= gl.right) return;
    L.w = r.width;
    L.h = r.height;
    L.floor = gl.top - r.top;
    L.x = (gl.right + gr.left) / 2 - r.left;
    L.half = (gr.left - gl.right) / 2;
    L.H = L.half / 0.3;
    L.small = L.H > L.w * 0.25;
    L.ada = L.small ? L.H * 0.44 : L.w * 0.137;
    const gap = (L.ada + L.H * 0.31 + L.x - L.H * 0.2) / 2 + L.H * 0.02;
    L.pay = L.small ? [gap, L.floor - L.H * (lever ? 0.95 : 0.78)] : [L.w * 0.335, L.floor - L.H * 0.72];
    L.lever = L.small ? gap : L.w * 0.462;
    L.knob = L.small ? Math.max(28, L.H * 0.165) : L.H * 0.17;
    L.box = { x: b.left - r.left, y: b.top - r.top, s: b.width };
    if (!busy) {
      A.x = L.x;
      if (A.grip) A.grip = boxHand();
    }
    handsLoose = false;
    svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
    if (lever) {
      Object.assign(lever.style, { left: `${L.lever - L.knob}px`, top: `${L.floor - leverLength() - L.knob}px`, width: `${L.knob * 2}px`, height: `${leverLength() + L.knob}px` });
      lever.style.setProperty('--knob', `${L.knob * 2}px`);
    }
    if (bubble) Object.assign(bubble.style, { left: `${L.ada}px`, top: `${L.floor - L.H * (L.small ? 1.5 : 1.13)}px` });
    if (plugButton) Object.assign(plugButton.style, { left: `${socketAt()[0]}px`, top: `${socketAt()[1]}px` });
    settle(0);
    draw();
  }
  const leverLength = () => L.H * (L.small ? 0.46 : 0.58);
  const coinR = () => L.H * (L.small ? 0.168 : 0.185);
  const palm = (i: number): P => {
    const u = L.H, up = clamp(Ada.lift[i]), dir = i ? 1 : -1;
    return [L.ada + dir * u * mix(L.small ? 0.37 : 0.42, L.small ? 0.185 : 0.4, up), L.floor - u * mix(0.3, L.small ? 1.08 : 0.74, up) + dip[i].x * u];
  };
  const inPalm = (i: number): P => ((p) => [p[0], p[1] - coinR() * 0.75] as P)(palm(i));
  const mouthAt = (): P => [L.pay[0], L.pay[1] + L.H * 0.05];
  const TAG = 0.37; // how wide a tag is, in body heights
  const boardAt = (i: number): P => [L.pay[0], L.pay[1] - L.H * (0.47 + i * 0.2)];
  const socketAt = (): P => [L.pay[0] + L.H * 0.2, L.pay[1] - L.H * 0.42];
  const payDoorstep = (): P => [L.pay[0] + L.H * (L.small ? 0.27 : 0.33), L.pay[1] + L.H * (L.small ? 0.16 : 0.06)];
  const boxHand = (): P => [L.box.x + L.box.s * 0.2 + L.H * 0.07, L.box.y + L.box.s * 0.5 + L.H * 0.1];
  const noteAt = (): P => [L.box.x + L.box.s * 1.35 + noteSize() / 2, L.box.y + L.box.s * 0.5 - noteSize() * 0.23];
  const noteSize = () => Math.min(L.box.s * 2.6, L.w - 6 - (L.box.x + L.box.s * 1.35));
  // Over the agent's head on a phone; between the cords and the writing on a desktop.
  const trayAt = (): P => [L.small ? L.box.x + L.box.s + L.H * 0.06 : L.w * 0.492, mix(-L.H * 0.3, L.floor - L.H * (L.small ? 1.2 : 0.62), S.tray)];
  const shoulder = (side: number): P => [A.x + side * 0.3 * L.H, L.floor - 0.18 * L.H];
  const toPage = ([hx, hy]: P): P => {
    const rad = (A.rot * Math.PI) / 180, [X, Y] = [hx * L.H * A.sx, hy * L.H * A.sy];
    return [A.x + X * Math.cos(rad) - Y * Math.sin(rad), A.y + L.floor + X * Math.sin(rad) + Y * Math.cos(rad)];
  };

  const seen = { ada: [1, -0.1] as P, pay: [0, 0.1] as P, agent: [0, 0] as P };
  /** Lets everything with weight move on by dt seconds. True while there is something left to see. */
  function settle(dt: number) {
    let moving = false;
    for (const s of dip) moving = s.step(dt) || moving;
    if (pull) moving = pull.p.step(dt) || moving;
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
    wall.style.clipPath = S.writing < 1 ? `inset(-20% ${(1 - S.writing) * 100}% -20% -2%)` : '';
    if (bubble) Object.assign(bubble.style, { transform: `translate(-50%, -100%) scale(${S.bubble})`, visibility: S.bubble > 0.01 ? 'visible' : 'hidden' });
    drawLever();

    set(floorL, { d: `M0 ${fy}H${L.x - L.half}M${L.x + L.half} ${fy}H${L.w}`, 'stroke-width': line });
    const sw = Math.max(S.door, lever ? held() * 0.28 : 0) * 1.5, leaf = L.half - 1.5;
    set(doorL, { d: `M${L.x - L.half} ${fy}l${Math.cos(sw) * leaf} ${Math.sin(sw) * leaf}`, 'stroke-width': line });
    set(doorR, { d: `M${L.x + L.half} ${fy}l${-Math.cos(sw) * leaf} ${Math.sin(sw) * leaf}`, 'stroke-width': line });
    set(clipRect, { d: `M0 ${-u}H${L.w}V${L.floor + 1}H${L.x + L.half}V${L.h}H${L.x - L.half}V${L.floor + 1}H0Z` });

    // box, tick and the number beside it
    const b = L.box, bw = b.s * 0.11;
    set(box, { d: `M${b.x + bw / 2} ${b.y + bw / 2}h${b.s - bw}v${b.s - bw}h${bw - b.s}z`, 'stroke-width': bw * (1 + S.glow * 0.5), fill: S.glow > 0.02 ? C.yellow : 'none', 'fill-opacity': S.glow, visibility: S.writing > 0.9 ? 'visible' : 'hidden' });
    set(mark, { d: `M${b.x + b.s * 0.2} ${b.y + b.s * 0.5}L${b.x + b.s * 0.45} ${b.y + b.s * 0.78}L${b.x + b.s * 1.12} ${b.y - b.s * 0.16}`, 'stroke-width': bw * 1.7, 'stroke-dashoffset': 1 - S.tick, opacity: S.tick ? 1 : 0 });
    set(asks, { x: b.x + b.s / 2, y: b.y + b.s * 0.82, 'font-size': b.s * 0.95 * S.asks, opacity: S.asks ? 1 : 0 });
    if (note) set(note.g, { transform: `translate(${noteAt()}) scale(${Math.max(0.001, noteSize() * S.note)})` });
    const says = S.asks > 0.5 ? 'with a question mark' : S.tick === 1 ? 'ticked' : 'not ticked';
    if (says !== boxSays) root.querySelector('.box')!.setAttribute('aria-label', (boxSays = says));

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
    for (const c of coins) set(c.g, { transform: `translate(${c.hand === null ? c.at : inPalm(c.hand)}) scale(${coinR()})` });
  }

  /** How far the visitor has pulled by now. The trapdoor and the plug follow the hand, and go back with it. */
  const held = () => (pull ? clamp(pull.p.x) : 0);
  function drawLever() {
    if (!lever) return;
    const u = L.H, a = held() * (L.small ? 0.52 : 0.68), len = leverLength(), r = L.knob;
    const tip: P = [L.lever + Math.sin(a) * len * 0.9, L.floor - Math.cos(a) * len];
    set(pole, { d: `M${L.lever} ${L.floor}L${tip}`, 'stroke-width': u * 0.05 });
    set(foot, { d: `M${L.lever - u * 0.13} ${L.floor + 1}a${u * 0.13} ${u * 0.13} 0 0 1 ${u * 0.26} 0z` });
    set(knob, { cx: tip[0], cy: tip[1], r: r * 0.95, 'stroke-width': r * 0.1, fill: quiet ? C.pink : C.red });
    set(pullWord, { x: tip[0], y: tip[1] + r * 0.17, 'font-size': r * 0.48, fill: quiet ? C.red : C.cream });
  }

  function drawPayments() {
    const u = L.H, w = u * (L.small ? 0.285 : 0.31), h = u * 0.25, tired = pay.asleep;
    const [x, y] = L.pay, top = y - h;
    set(payBody, { d: `M${x - w} ${y + h}V${top + h * 0.75}Q${x - w} ${top} ${x - w * 0.42} ${top}H${x + w * 0.42}Q${x + w} ${top} ${x + w} ${top + h * 0.75}V${y + h}Z` });
    if (plugButton) {
      plugButton.querySelector('span')!.style.visibility = pay.asleep > 0.1 ? 'hidden' : 'visible';
      // The plug sits in the wall above until somebody pulls it; then it hangs down at the side.
      const [sx, sy] = socketAt(), off = Math.max(clamp(pay.asleep), held() * 0.3);
      const [px, py] = [mix(sx, x + w + u * 0.13, off), mix(sy, y + h * 0.9, off)];
      set(socket, { d: `M${sx - u * 0.095} ${sy - u * 0.11}h${u * 0.19}v${u * 0.13}h${-u * 0.19}z`, 'stroke-width': u * 0.018 });
      set(cable, { d: `M${x + u * 0.06} ${top + 2}C${x + u * 0.06} ${top - u * 0.12} ${mix(px, x + w + u * 0.13, off)} ${mix(top - u * 0.02, top - u * 0.2, off)} ${px} ${py + (off < 0.5 ? u * 0.1 : -u * 0.1)}`, 'stroke-width': u * 0.022 });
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
    board.forEach((t, i) => set(t.g, { transform: `translate(${mixP(t.from, boardAt(i), t.t)}) scale(${u * TAG})` }));
  }

  function drawAda() {
    const u = L.H, x = L.ada, y = L.floor, w = u * 0.3, r = w * 0.7, sink = (dip[0].x + dip[1].x) * u * 0.3, top = y - u * 0.93 + sink;
    [0, 1].forEach((i) => {
      const dir = i ? 1 : -1, lift = clamp(Ada.lift[i]);
      set(adaArms[i], { d: limb([x + dir * w * 0.72, y - u * 0.5 + sink], palm(i), u * (L.small ? mix(0.36, 0.68, lift) : mix(0.6, 0.46, lift)), -dir * mix(1, L.small ? 1 : -1, lift)), 'stroke-width': u * 0.085 });
    });
    set(adaBun, { cx: x - u * 0.02, cy: top - u * 0.05, r: u * 0.085 });
    set(adaBody, { d: `M${x - w} ${y}C${x - w} ${y - u * 0.35} ${x - r} ${y - u * 0.4} ${x - r} ${top + w * 0.72}A${r} ${w * 0.72} 0 0 1 ${x + r} ${top + w * 0.72}C${x + r} ${y - u * 0.4} ${x + w} ${y - u * 0.35} ${x + w} ${y}Z` });
    set(adaHair, { d: `M${x - w * 0.72} ${top + w * 0.8}A${w * 0.72} ${w * 0.8} 0 0 1 ${x + w * 0.72} ${top + w * 0.8}Q${x + w * 0.5} ${top + w * 0.3} ${x - w * 0.1} ${top + w * 0.42}Q${x - w * 0.5} ${top + w * 0.5} ${x - w * 0.72} ${top + w * 0.8}Z` });
    face(x + seen.ada[0] * u * 0.012, top + u * 0.26, u * (0.045 + 0.014 * Ada.joy), w * 0.27, seen.ada, adaEyes);
    const laugh = Ada.joy > 0.5, m = u * mix(0.04, 0.075, Ada.joy), my = top + u * (0.36 + Ada.sad * 0.03);
    set(adaMouth, { d: `M${x - m} ${my}Q${x} ${my + m * mix(mix(0.9, -1, Ada.sad), 2.6, Ada.joy)} ${x + m} ${my}${laugh ? 'Z' : ''}`, fill: laugh ? C.ink : 'none', stroke: laugh ? C.ink : C.cream, 'stroke-width': u * 0.018 });
    set(adaName, { x, y: y - u * 0.16, 'font-size': u * 0.12 });
  }

  function drawTray() {
    const u = L.H, [x, y] = trayAt(), w = u * 0.27, on = S.tray > 0.01 ? 'visible' : 'hidden';
    for (const g of [trayG, trayFront]) g.setAttribute('visibility', on);
    set(trayRope, { d: `M${x} -4V${y - u * 0.26}L${x - w} ${y}M${x} ${y - u * 0.26}L${x + w} ${y}`, 'stroke-width': Math.max(3, u * 0.016) });
    set(trayBox, { d: `M${x - w * 1.08} ${y}H${x + w * 1.08}L${x + w * 0.98} ${y + u * 0.115}H${x - w * 0.98}Z` });
    set(trayName, { x, y: y + u * 0.077, 'font-size': u * 0.052 });
    // The order: in the hand that brings it, then lying in the tray.
    const [hx, hy] = hands[L.small ? 1 : 0];
    tile.setAttribute('visibility', S.tile > 0.01 ? 'visible' : 'hidden');
    set(tile, { transform: `translate(${mixP([hx.x, hy.x - u * 0.05], [x - u * 0.02, y - u * 0.075], S.tiled)}) rotate(${mix(6, -7, S.tiled)}) scale(${Math.max(0.001, S.tile) * u * 0.34})` });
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
    const far = (a: P, h: P, hold: P | null) => Math.max(u * 0.42, hold ? Math.hypot(h[0] - a[0], h[1] - a[1]) * 1.1 : 0);
    set(limbs[0], { d: limb(sl, hl, far(sl, hl, A.touch), A.touch && !L.small ? 1 : -1), 'stroke-width': u * 0.075 });
    // On a phone the writing is right above: the arm goes round the head, not through it.
    const round = L.small && A.grip && hr[1] < sr[1] - u * 0.4;
    set(limbs[1], { d: round ? `M${sr}C${A.x + u * 0.46} ${sr[1] - u * 0.06} ${A.x + u * 0.4} ${mix(sr[1], hr[1], 0.75)} ${hr}` : limb(sr, hr, far(sr, hr, A.grip), A.grip ? -1 : 1), 'stroke-width': u * 0.075 });
    set(brush, { d: `M${hr[0]} ${hr[1]}l${-u * 0.07} ${-u * 0.1}`, 'stroke-width': u * 0.04, opacity: A.brush > 0.5 ? 1 : 0 });
    // The number comes down from the wall into the agent's hand.
    if (carry) set(carry.g, { transform: `translate(${mixP(carry.from, L.small ? [hl[0] - u * 0.13, hl[1] + u * 0.05] : [hl[0], hl[1] - u * 0.03], carry.t)}) scale(${mix(noteSize(), u * TAG, carry.t)})` });
  }

  // ---- time
  let busy = 0, last = 0, running = false;
  const live = new Set<(now: number) => void>();
  function frame(now: number) {
    const dt = clamp((now - last) / 1000, 0.001, 1 / 30);
    last = now;
    for (const f of [...live]) f(now);
    // Two small steps keep the stiff springs steady on slow frames.
    settle(dt / 2);
    const moving = settle(dt / 2);
    draw();
    if (live.size || moving) requestAnimationFrame(frame);
    else running = false;
  }
  function wake() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  let pace = 1;
  let take = 0; // goes up whenever the visitor starts something new, which stops what was going on
  /** Runs f from 0 to 1. A free one goes on when the visitor pulls something else. */
  function tween(ms: number, f: (t: number) => void, curve = ease, free = false) {
    const mine = take;
    const dead = () => !free && mine !== take;
    if (dead()) return Promise.reject(new Stopped());
    if (reduced()) {
      f(1);
      wake();
      return pause(Math.min(ms, 380));
    }
    busy++;
    return new Promise<void>((done, stop) => {
      const t0 = performance.now();
      const run = (now: number) => {
        const t = clamp((now - t0) / (ms * pace));
        if (!dead()) f(curve(t));
        if (t < 1 && !dead()) return;
        live.delete(run);
        busy--;
        if (dead()) stop(new Stopped());
        else done();
      };
      live.add(run);
      wake();
    });
  }
  /** A rest, so that the eye can follow. */
  async function pause(ms: number) {
    const mine = take;
    busy++;
    await sleep(ms * pace);
    busy--;
    if (mine !== take) throw new Stopped();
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
    coinG.prepend(g); // a new coin comes past behind the ones she holds
    const c: Coin = { at: mouthAt(), hand: null, g };
    coins.push(c);
    return c;
  }
  const drop = (t: Tag | null) => t?.g.remove();
  const newTag = (parent: Element, text: string): Tag => ({ text, g: drawTag(parent, text, text.startsWith('No') ? C.blue : C.red) });
  const write = (text: string) => {
    drop(note);
    note = newTag(noteG, text);
  };
  const post = (text: string, from = boardAt(0), t = 1) => {
    const tag = { ...newTag(boardG, text), from, t };
    board.push(tag);
    return tag;
  };

  const room = {
    /** Whoever has seen a story once gets it faster the next time. */
    seenBefore: (yes: boolean) => void (pace = yes ? 0.55 : 1),
    paid: () => coins.length,

    /** Whatever was going on, stop, and get everyone back to where this pull begins. */
    async ready(start: Start) {
      const paid = start === 'before' ? 0 : 1, ticked = start === 'done' ? Math.round(S.tick) : 0;
      const number = opts.numbers && (NUMBER[opts.numbers](1));
      const there = !busy && A.on && !A.y && Math.abs(A.x - L.x) < 2 && S.tick === ticked && !S.tile && coins.length === paid && board.length === (number ? paid : 0) && (note?.text ?? null) === (number ?? null);
      take++;
      if (there) return;
      requests = 1;
      const away = !A.on || Math.abs(A.x - L.x) > L.H * 0.4 || A.y > 1;
      if (away) {
        Object.assign(A, { on: true, y: 0, x: A.on && !A.y ? Math.min(A.x, L.w + L.H * 0.3) : L.w + L.H * 0.3, brush: 0, touch: null, grip: null, ...REST });
        handsLoose = false;
      } else letGo();
      drop(carry);
      carry = null;
      const extra = coins.slice(paid).map((c) => ({ c, from: c.hand === null ? c.at : inPalm(c.hand) }));
      for (const { c } of extra) c.hand = null;
      if (paid && coins[0]) coins[0].hand = 1;
      board.splice(number ? paid : 0).forEach(drop);
      if (number && paid && !board.length) post(number);
      if (number && note?.text !== number) write(number);
      const [s, a, p, ada] = [{ ...S }, { ...A }, { ...pay }, { ...Ada, lift: [...Ada.lift] }];
      pay.look = [0, 0.1];
      await tween(away ? 460 : 280, (t) => {
        for (const k of ['door', 'asks', 'glow', 'heapHop', 'tray', 'tile'] as const) S[k] = s[k] * (1 - t);
        Object.assign(S, { tick: mix(s.tick, ticked, t), writing: mix(s.writing, 1, t), note: mix(s.note, 1, t) });
        Object.assign(A, { x: mix(a.x, L.x, t), step: away ? t * 4 : 0, rot: mix(a.rot, 0, t), sx: mix(a.sx, 1, t), sy: mix(a.sy, 1, t), wide: mix(a.wide, 1, t), mouth: mix(a.mouth, 0.4, t), look: mixP(a.look, [0, 0], t) });
        if (!away) Object.assign(A, { left: mixP(a.left, REST.left, t), right: mixP(a.right, REST.right, t) });
        Object.assign(pay, { mouth: p.mouth * (1 - t), asleep: p.asleep * (1 - t) });
        Object.assign(Ada, { joy: mix(ada.joy, paid * 0.35, t), sad: ada.sad * (1 - t), lift: [ada.lift[0] * (1 - t), mix(ada.lift[1], paid, t)] });
        for (const { c, from } of extra) c.at = mixP(from, mouthAt(), t);
      }, out);
      for (const { c } of extra) c.g.remove();
      coins = coins.slice(0, paid);
      if (paid && !coins[0]) newCoin().hand = 1;
      Object.assign(S, { tiled: 0 });
      Object.assign(A, { step: 0, brush: 0 });
      Ada.look = paid ? [0.5, -0.6] : [1, -0.1];
      await pause(120);
    },

    /** Looks at its note, and the box it looks at lights up once. */
    async read() {
      await pose(260, { look: [0.75, -0.9] });
      await tween(reduced() ? 380 : 520, (t) => (S.glow = reduced() ? 0 : Math.sin(t * Math.PI)), linear);
      await pause(160);
    },
    /** Takes the number from the wall. If there is none, this request gets a new one, which goes on the wall first. */
    async takeNumber() {
      if (!note) {
        write(NUMBER[opts.numbers!](++requests));
        S.note = 0;
        await tween(340, (t) => (S.note = t), over);
        await pause(420);
      }
      carry = { ...newTag(carryG, note!.text), from: noteAt(), t: 0 };
      const mine = carry;
      await tween(600, (t) => (mine.t = t));
      await pause(140);
    },
    /** Goes to Payments with it. */
    async ask() {
      A.touch = shoulder(-1);
      pay.look = [1, 0.1];
      await pose(420, { touch: payDoorstep(), look: [-1, -0.2], rot: L.small ? 0 : -4 });
      await pause(260);
    },
    /** A coin for Ada. Once Payments has let go of it, no crash stops it. */
    async pay() {
      const i = coins.length ? 0 : 1; // the first goes in the hand nearer to Payments
      if (carry) {
        // Payments keeps the number, then pays.
        const tag = post(carry.text, [hands[0][0].x, hands[0][1].x], 0);
        drop(carry);
        carry = null;
        await tween(420, (t) => (tag.t = t));
        await pause(160);
      }
      const c = newCoin(), mine = take;
      busy++;
      await tween(180, (t) => (pay.mouth = t), ease, true);
      await tween(680, (t) => {
        if (!coins.includes(c)) return;
        Ada.lift[i] = Math.min(1, t * 1.6);
        const p = mixP(mouthAt(), inPalm(i), t);
        c.at = [p[0], p[1] - Math.sin(t * Math.PI) * L.H * (L.small ? (i ? 0.2 : 0.42) : i ? 0.3 : 0.4)];
      }, linear, true);
      if (coins.includes(c)) {
        c.hand = i;
        dip[i].v = reduced() ? 0 : 3;
        Ada.look = [i ? 0.6 : -0.6, -0.9];
        const was = Ada.joy;
        await tween(260, (t) => ((Ada.joy = mix(was, i ? 0.35 : 1, t)), (pay.mouth = 1 - t)), ease, true);
      }
      busy--;
      if (mine !== take) throw new Stopped();
    },
    /** Payments has paid this number before, and says so. */
    async refuse() {
      pay.look = [0, -1.1];
      await pause(520);
      paySays.textContent = 'PAID';
      pay.look = [1, 0.1];
      await tween(260, (t) => (pay.mouth = t));
      await pause(300);
    },
    async back() {
      drop(carry);
      carry = null;
      await pose(300, { touch: shoulder(-1), rot: 0, look: [0, 0] });
      Object.assign(A, { touch: null, left: REST.left });
      if (paySays.textContent) await tween(200, (t) => (pay.mouth = 1 - t));
      paySays.textContent = '';
    },

    /** Calls `gone` when the agent has landed at the bottom. */
    async drop(gone = () => {}) {
      take++;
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
      drop(carry);
      carry = null;
      S.heap++;
      await tween(320, (t) => (S.heapHop = Math.sin(t * Math.PI)), linear);
      gone();
      await tween(240, (t) => (S.door = 1 - t));
      await pause(260);
    },
    async enter() {
      Object.assign(A, { on: true, x: L.w + L.H * 0.4, y: 0, rot: 0, sx: 1, sy: 1, wide: 1, mouth: 0.4, look: [-0.9, 0], ...REST, brush: 0, touch: null, grip: null });
      handsLoose = false;
      const from = A.x;
      await tween(L.small ? 900 : 1150, (t) => ((A.x = mix(from, L.x, t)), (A.step = t * (L.small ? 4 : 7))), linear);
      A.step = 0;
      await pause(300);
    },
    /** Ada tries again, and it becomes a new job on the wall. */
    async adaAsks() {
      Ada.look = [1, -0.2];
      await tween(260, (t) => (S.bubble = 1 + Math.sin(t * Math.PI) * 0.12), linear);
      await pause(500);
      await tween(200, (t) => (S.bubble = 1 - t));
      const s = { ...S };
      await tween(300, (t) => Object.assign(S, { writing: 1 - t, tick: s.tick * (1 - t), note: s.note * (1 - t) }));
      const same = opts.numbers === 'order'; // the order's number is part of the job; a request has none yet
      if (!same) {
        drop(note);
        note = null;
      }
      await tween(460, (t) => Object.assign(S, { writing: t, note: same ? t : 0 }));
      await pause(300);
    },
    async payDown() {
      const from = held() * 0.3;
      await tween(560, (t) => (pay.asleep = Math.max(from, t)));
      await pause(350);
    },
    /** Knocks, waits for an answer, knocks again. */
    async knock() {
      for (let i = 0; i < 2; i++) {
        await tween(520, (t) => (A.touch = [payDoorstep()[0] + (1 - Math.abs(Math.sin(t * Math.PI * 2))) * L.H * 0.09, payDoorstep()[1]]), linear);
        await pause(420);
      }
    },
    /** The order goes into the tray, and stays there. */
    async leaveOrder() {
      await room.back();
      await tween(480, (t) => (S.tray = t));
      const side = L.small ? 'grip' : 'touch';
      A[side] = shoulder(L.small ? 1 : -1);
      await tween(260, (t) => (S.tile = t), over);
      const to = trayAt();
      await pose(480, { [side]: [to[0] + L.H * (L.small ? 0.02 : 0.08), to[1] - L.H * 0.08], look: [L.small ? 0.3 : -0.9, -1] });
      await tween(140, (t) => (S.tiled = t));
      await pose(340, { [side]: shoulder(L.small ? 1 : -1), look: [0, 0] });
      Object.assign(A, { grip: null, touch: null, ...REST });
      await tween(200, (t) => (S.asks = t), over);
      Ada.look = [1, -0.4];
      await tween(300, (t) => (Ada.sad = t));
    },

    /** The lever or the plug. */
    onPull(button: HTMLButtonElement, fire: () => void) {
      pull = new Pull(button, fire, wake);
    },
    /** The lever steps back, and Ada has something to say. */
    async next() {
      quiet = true;
      await tween(320, (t) => (S.bubble = t), over);
    },
    showBubble(on: boolean) {
      S.bubble = on ? 1 : 0;
      wake();
    },
  };

  if (opts.start !== 'before') {
    newCoin().hand = 1;
    Object.assign(Ada, { lift: [0, 1], joy: 0.35, look: [0.5, -0.6] });
    if (opts.start === 'paid') Object.assign(A, { grip: [0, 0], brush: 1, rot: 3, look: [0.9, -1] }); // measure() puts the hand at the box
    else S.tick = 1;
  }
  if (opts.numbers) {
    requests = 1;
    S.note = 1;
    write(NUMBER[opts.numbers](1));
    if (opts.start !== 'before') post(note!.text);
  }

  new ResizeObserver(measure).observe(root);
  document.fonts.ready.then(measure);
  measure();
  return room;
}
