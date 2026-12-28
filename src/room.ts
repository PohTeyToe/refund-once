// One storey of the building: Ada, Payments, the agent on its trapdoor and the writing on the wall. Sizes
// come from the page's own boxes (style.css), so a resize only has to measure again. Nothing moves, and
// no frame is drawn, unless the visitor set something going.
import { C, clamp, drawKey, ease, el, type KeyShape, limb, linear, mix, mixP, out, over, type P, reduced, set, sleep, Spring, word } from './draw.ts';
import { Pull } from './pull.ts';

/** Thrown inside the agent's work when the visitor pulls something else. */
export class Stopped extends Error {}
export type Room = ReturnType<typeof createRoom>;
type Coin = { at: P; spin: number; hand: 0 | 1 | null; g: Element };
type Key = { shape: KeyShape; g: Element; fall: number; swing: Spring };

export function createRoom(root: HTMLElement, opts: { keys: 'none' | 'call' | 'order'; start: 'before' | 'paid' }) {
  const svg = root.querySelector('svg')!;
  const wall = root.querySelector<HTMLElement>('.wall')!;
  const q = (s: string) => root.querySelector(s)!.getBoundingClientRect();
  const hasLever = !!root.querySelector('.lever');
  const L = { w: 0, h: 0, floor: 0, x: 0, half: 0, H: 1, ada: 0, pay: [0, 0] as P, lever: 0, knob: 0, box: { x: 0, y: 0, s: 0 }, small: false };

  // ---- parts, back to front
  const uid = root.id;
  const clipRect = el(el(el(svg, 'defs'), 'clipPath', { id: `${uid}-open` }), 'path');
  const box = el(svg, 'path', { fill: 'none', stroke: C.ink, 'stroke-linejoin': 'round' });
  const mark = el(svg, 'path', { fill: 'none', stroke: C.blue, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', pathLength: 1, 'stroke-dasharray': '1 2' });
  const asks = word(svg, '?', C.ink);
  const noteG = el(svg, 'g');
  const night = el(svg, 'rect', { fill: C.ink });
  const moon = el(svg, 'path', { fill: C.cream, d: 'M.3-.95A1 1 0 1 0 .95 .3 .8 .8 0 0 1 .3-.95Z' });
  const heapG = el(svg, 'g');
  const hooks = el(svg, 'g');
  const payG = el(svg, 'g');
  const adaG = el(svg, 'g');
  const trayG = el(svg, 'g');
  const agentG = el(svg, 'g', { 'clip-path': `url(#${uid}-open)` });
  const tileG = el(svg, 'g');
  const pullG = el(svg, 'g'); // in front of the agent's arm
  const coinG = el(svg, 'g');
  const floorL = el(svg, 'path', { stroke: C.ink });
  const doorL = el(svg, 'path', { stroke: C.ink });
  const doorR = el(svg, 'path', { stroke: C.ink });

  const eye = (g: Element) => [el(g, 'ellipse', { fill: C.cream }), el(g, 'circle', { fill: C.ink })];
  const face = (x: number, y: number, r: number, gap: number, look: P, lid: number, parts: Element[][]) =>
    parts.forEach(([white, dot], i) => {
      const ex = x + (i ? 1 : -1) * gap;
      set(white, { cx: ex, cy: y, rx: r, ry: Math.max(r * 0.1, r * 1.16 * (1 - lid)) });
      set(dot, { cx: ex + look[0] * r * 0.42, cy: y + look[1] * r * 0.5, r: lid > 0.6 ? 0 : r * 0.5 });
    });

  // Payments
  const pay = { mouth: 0, asleep: 0, look: [0, 0.1] as P, shake: 0, hop: 0 };
  const hasPlug = !!root.querySelector('[data-cause=down]');
  const socket = el(payG, 'path', { fill: C.cream, stroke: C.ink });
  const cable = el(payG, 'path', { fill: 'none', stroke: C.ink, 'stroke-linecap': 'round' });
  const plug = el(payG, 'path', { fill: C.ink });
  const payBody = el(payG, 'path', { fill: C.ink });
  const payEyes = [eye(payG), eye(payG)];
  const payLids = [el(payG, 'path', { fill: C.red }), el(payG, 'path', { fill: C.red })];
  const payShut = el(payG, 'path', { fill: 'none', stroke: C.cream, 'stroke-linecap': 'round' });
  const payMouth = el(payG, 'rect', { fill: C.pink });
  const paySays = word(payG, '', C.ink);
  const payName = word(payG, 'PAYMENTS', C.cream);
  const payButtons = el(payG, 'g');

  // The agent. Hands are in body heights from its feet, unless they hold on to something in the room.
  const A = {
    on: true, x: 0, y: 0, rot: 0, sx: 1, sy: 1, look: [0, 0] as P, wide: 1, mouth: 0.4, step: 0, brush: 0,
    left: [-0.3, -0.18] as P, right: [0.3, -0.18] as P, touch: null as P | null, grip: null as P | null,
  };
  const REST = { left: [-0.3, -0.18] as P, right: [0.3, -0.18] as P };
  const limbs = [0, 1].map(() => el(agentG, 'path', { fill: 'none', stroke: C.blue, 'stroke-linecap': 'round' }));
  const brush = el(agentG, 'path', { stroke: C.ink, 'stroke-linecap': 'round' });
  const carryG = el(agentG, 'g');
  const body = el(agentG, 'g');
  const legs = [0, 1].map(() => el(body, 'path', { fill: C.ink }));
  const torso = el(body, 'path', { fill: C.blue });
  const chest = word(body, 'AGENT', C.cream);
  const agentEyes = [eye(body), eye(body)];
  const agentMouth = el(body, 'path', { fill: 'none', stroke: C.cream, 'stroke-linecap': 'round' });
  const hands = [0, 1].map(() => [new Spring(0, 520, 30), new Spring(0, 520, 30)]);
  let handsLoose = false; // false: put them straight where they belong

  // Ada
  const Ada = { joy: 0, hop: 0, sad: 0, lift: [0, 0], look: [1, -0.1] as P, wave: 0 };
  const dip = [new Spring(0, 300, 13), new Spring(0, 300, 13)];
  const adaArms = [0, 1].map(() => el(adaG, 'path', { fill: 'none', stroke: C.red, 'stroke-linecap': 'round' }));
  const adaBun = el(adaG, 'circle', { fill: C.ink });
  const adaBody = el(adaG, 'path', { fill: C.red });
  const adaHair = el(adaG, 'path', { fill: C.ink });
  const adaEyes = [eye(adaG), eye(adaG)];
  const adaMouth = el(adaG, 'path', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const adaName = word(adaG, 'ADA', C.cream);

  const bubble = el(adaG, 'path', { fill: C.cream });
  const bubbleSays = word(adaG, 'Refund?', C.ink);

  // The tray where an order waits for a person, let down from the ceiling when it is needed
  const trayRope = el(trayG, 'path', { fill: 'none', stroke: C.ink, 'stroke-linejoin': 'round' });
  const trayBox = el(tileG, 'path', { fill: C.ink });
  const trayName = word(tileG, 'FOR A PERSON', C.cream);
  const tile = el(svg, 'g');
  tileG.before(tile);
  el(tile, 'path', { fill: C.cream, stroke: C.ink, 'stroke-width': 0.05, d: 'M-.5-.29H.5V.29H-.5Z' });
  set(word(tile, 'ADA $32', C.ink), { y: 0.02, 'font-size': 0.19 });
  const bob = new Spring(0, 70, 4);

  const S = { door: 0, tick: 0, asks: 0, shake: 0, heap: 0, heapHop: 0, glow: 0, unwind: 0, night: 0, moon: 0, note: 0, writing: 1, tray: 0, tile: 0, tiled: 0, bubble: 0 };
  let coins: Coin[] = [];
  let hung: Key[] = [];
  let carry = null as Key | null;
  const saved = { key: null as Key | null }; // as the agent wrote it on the wall
  let nextShape = 1;
  const pulls: { kind: keyof typeof peek; pull: Pull }[] = [];
  let boxSays = '';
  const peek = { door: 0, night: 0, note: 0, wave: 0, sleep: 0 };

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
    const gap = (L.ada + L.H * 0.31 + L.x - L.H * 0.2) / 2;
    L.pay = L.small ? [gap + L.H * 0.02, L.floor - L.H * (hasLever ? 0.95 : 0.76)] : [L.w * 0.335, L.floor - L.H * (hasLever ? 0.72 : 0.62)];
    L.lever = L.small ? gap : L.w * 0.462;
    L.knob = L.small ? Math.max(28, L.H * 0.165) : L.H * 0.17;
    L.box = { x: b.left - r.left, y: b.top - r.top, s: b.width };
    if (!busy) {
      A.x = L.x;
      if (A.grip) A.grip = boxHand();
    }
    handsLoose = false;
    svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
    const lever = root.querySelector<HTMLElement>('.lever');
    if (lever) {
      Object.assign(lever.style, { left: `${L.lever - L.knob}px`, top: `${L.floor - leverLength() - L.knob}px`, width: `${L.knob * 2}px`, height: `${leverLength() + L.knob}px` });
      lever.style.setProperty('--knob', `${L.knob * 2}px`);
    }
    for (const { pull } of pulls) pull.measure(r, leverLength());
    settle(0);
    draw();
  }
  const leverLength = () => L.H * (L.small ? 0.46 : 0.58);
  const coinR = () => L.H * (L.small ? 0.168 : 0.185);
  const palm = (i: number): P => {
    const u = L.H, up = clamp(Ada.lift[i], 0, 1.2), dir = i ? 1 : -1;
    const wave = Math.sin(Ada.wave * Math.PI * 4) * 0.1 * i;
    return [L.ada + dir * u * mix(L.small ? 0.37 : 0.42, L.small ? 0.185 : 0.4, up) + wave * u, L.floor - u * mix(0.3, L.small ? 1.08 : 0.74, up) - Ada.hop * u + dip[i].x * u];
  };
  const inPalm = (i: number): P => ((p) => [p[0], p[1] - coinR() * 0.75] as P)(palm(i));
  const mouthAt = (): P => [L.pay[0], L.pay[1] + L.H * 0.05];
  const hookAt = (i: number): P => [L.pay[0] + (i ? 1 : -1) * L.H * 0.14, L.pay[1] + L.H * 0.25];
  // On a phone they stand too close for a stretched arm, so the hand goes under Payments' chin.
  const payDoorstep = (): P => (L.small ? (hasLever ? [L.pay[0] + L.H * 0.27, L.pay[1] + L.H * 0.16] : [L.pay[0] + L.H * 0.13, L.pay[1] + L.H * 0.31]) : [L.pay[0] + L.H * 0.33, L.pay[1] + L.H * 0.06]);
  const boxHand = (): P => [L.box.x + L.box.s * 0.2 + L.H * 0.07, L.box.y + L.box.s * 0.5 + L.H * 0.1];
  // Beside the writing on a phone, over the agent's head; between the cords and the writing on a desktop.
  const trayAt = (): P => [L.small ? L.box.x + L.box.s + L.H * 0.06 : L.w * 0.492, mix(-L.H * 0.3, L.floor - L.H * (L.small ? 1.2 : 0.62), S.tray)];
  const shoulder = (side: number): P => [A.x + side * 0.3 * L.H, L.floor - 0.18 * L.H];

  // ---- eyes follow the pointer while nothing else is going on
  let gaze: P | null = null;
  const seen = { ada: [1, -0.1] as P, pay: [0, 0.1] as P, agent: [0, 0] as P };
  const toward = (from: P): P => {
    const [dx, dy] = [gaze![0] - from[0], gaze![1] - from[1]];
    const d = Math.max(L.H * 0.5, Math.hypot(dx, dy));
    return [(dx / d) * 1.1, (dy / d) * 1.1];
  };

  /** Lets everything with weight move on by dt seconds. True while there is something left to see. */
  function settle(dt: number) {
    let moving = false;
    const u = L.H;
    for (const s of dip) moving = s.step(dt) || moving;
    for (const k of hung) moving = k.swing.step(dt) || moving;
    for (const p of pulls) moving = p.pull.step(dt) || moving;
    moving = bob.step(dt) || moving;
    const rad = (A.rot * Math.PI) / 180;
    [A.touch ?? null, A.grip ?? null].forEach((hold, i) => {
      const [hx, hy] = i ? A.right : A.left;
      const [X, Y] = [hx * u * A.sx, hy * u * A.sy];
      const to = hold ?? [A.x + X * Math.cos(rad) - Y * Math.sin(rad), A.y + L.floor + X * Math.sin(rad) + Y * Math.cos(rad)];
      hands[i].forEach((s, axis) => {
        s.target = to[axis];
        if (handsLoose) moving = s.step(dt, 0.15) || moving;
        else s.snap(to[axis]);
      });
    });
    handsLoose = true;
    const idle = gaze && !busy && !reduced();
    const looks: [P, P][] = [
      [seen.ada, idle ? toward([L.ada, L.floor - u * 0.7]) : Ada.look],
      [seen.pay, idle && pay.asleep < 0.5 ? toward([L.pay[0], L.pay[1] - u * 0.15]) : pay.look],
      [seen.agent, idle && !A.grip ? toward([A.x, L.floor - u * 0.72]) : A.look],
    ];
    const k = dt && !reduced() ? 1 - Math.exp(-dt * 16) : 1;
    for (const [now, to] of looks)
      for (const i of [0, 1] as const) {
        now[i] = mix(now[i], to[i], k);
        if (Math.abs(now[i] - to[i]) > 0.01) moving = true;
        else now[i] = to[i];
      }
    return moving;
  }

  function draw() {
    if (!L.w) return;
    const u = L.H, now = performance.now();
    svg.style.transform = S.shake ? `translateY(${S.shake * Math.sin(now / 14) * 6}px)` : '';
    wall.style.clipPath = S.writing < 1 ? `inset(-20% ${(1 - S.writing) * 100}% -20% -2%)` : '';
    const line = Math.max(7, u * 0.035), fy = L.floor + line / 2;

    set(floorL, { d: `M0 ${fy}H${L.x - L.half}M${L.x + L.half} ${fy}H${L.w}`, 'stroke-width': line });
    const sw = Math.max(S.door, peek.door * 0.28) * 1.5, leaf = L.half - 1.5;
    set(doorL, { d: `M${L.x - L.half} ${fy}l${Math.cos(sw) * leaf} ${Math.sin(sw) * leaf}`, 'stroke-width': line });
    set(doorR, { d: `M${L.x + L.half} ${fy}l${-Math.cos(sw) * leaf} ${Math.sin(sw) * leaf}`, 'stroke-width': line });
    set(clipRect, { d: `M0 ${-u}H${L.w}V${L.floor + 1}H${L.x + L.half}V${L.h}H${L.x - L.half}V${L.floor + 1}H0Z` });

    // box, tick and the saved key
    const b = L.box, bw = b.s * 0.11;
    set(box, { d: `M${b.x + bw / 2} ${b.y + bw / 2}h${b.s - bw}v${b.s - bw}h${bw - b.s}z`, 'stroke-width': bw * (1 + S.glow * 0.5), fill: S.glow > 0.02 ? C.yellow : 'none', 'fill-opacity': S.glow, visibility: S.writing > 0.9 ? 'visible' : 'hidden' });
    set(mark, { d: `M${b.x + b.s * 0.2} ${b.y + b.s * 0.5}L${b.x + b.s * 0.45} ${b.y + b.s * 0.78}L${b.x + b.s * 1.12} ${b.y - b.s * 0.16}`, 'stroke-width': bw * 1.7, 'stroke-dashoffset': 1 - S.tick, opacity: S.tick ? 1 : 0 });
    set(asks, { x: b.x + b.s / 2, y: b.y + b.s * 0.82, 'font-size': b.s * 0.95 * S.asks, opacity: S.asks ? 1 : 0 });
    if (saved.key) {
      const s = b.s * 2 * S.note * (1 - peek.note * 0.5);
      set(saved.key.g, { transform: `translate(${b.x + b.s * 2.5} ${b.y + b.s * 0.42}) rotate(${-90 - S.unwind * 540}) scale(${Math.max(0.001, s)}) translate(0 -.5)`, opacity: 1 - peek.note * 0.7 });
    }

    const dark = Math.max(S.night, peek.night * 0.4);
    set(night, { width: L.w, height: L.floor, opacity: dark * 0.86 });
    root.classList.toggle('night', dark > 0.5);
    set(moon, { transform: `translate(${mix(-0.05, 1.05, S.moon) * L.w} ${L.floor * (0.62 - Math.sin(S.moon * Math.PI) * 0.36)}) scale(${u * 0.17})`, opacity: S.moon > 0 && S.moon < 1 ? 1 : 0 });

    drawPayments();
    drawAda();
    drawTray();
    for (const { kind, pull } of pulls) {
      // Pulled halfway, the thing it does has already begun; let go and it goes back.
      peek[kind] = pull.held ? clamp(pull.p.x) : reduced() || peek[kind] < 0.02 ? 0 : peek[kind] * 0.8;
      pull.draw(L.small ? 0.52 : 0.68);
    }
    drawAgent();
    const says = S.asks > 0.5 ? 'with a question mark' : S.tick === 1 ? 'ticked' : 'not ticked';
    if (says !== boxSays) root.querySelector('.box')!.setAttribute('aria-label', (boxSays = says));

    // agents dropped here, feet up on the hatch below
    while (heapG.childElementCount < Math.min(S.heap, 9)) {
      const g = el(heapG, 'g');
      el(g, 'path', { fill: C.blue, d: 'M-.2 1V.13a.2 .14 0 0 1 .4 0V1z' });
      el(g, 'path', { fill: C.ink, d: 'M-.17 .06v-.1a.075 .075 0 0 1 .15 0v.1zM.02 .06v-.1a.075 .075 0 0 1 .15 0v.1z' });
    }
    [...heapG.children].forEach((g, i, all) => {
      const y = L.h - u * (0.1 + 0.05 * i) - (i === all.length - 1 ? S.heapHop * u * 0.2 : 0);
      set(g, { transform: `translate(${L.x + [0, -0.07, 0.07][i % 3] * u} ${y}) rotate(${[7, -13, 16][i % 3]}) scale(${u * 0.88})` });
    });

    for (const c of coins) {
      const [x, y] = c.hand === null ? c.at : inPalm(c.hand);
      const r = coinR(), turn = c.hand === null ? Math.max(0.08, Math.abs(Math.cos(c.spin))) : 1;
      set(c.g, { transform: `translate(${x} ${y}) scale(${turn * r} ${r})` });
    }
  }

  function drawPayments() {
    const u = L.H, w = u * (L.small ? 0.285 : 0.31), h = u * 0.25, sleep = Math.max(pay.asleep, peek.sleep * 0.6);
    const x = L.pay[0] + Math.sin(pay.shake * Math.PI * 4) * u * 0.035, y = L.pay[1] - pay.hop * u + sleep * u * 0.03;
    const top = y - h * (1 - sleep * 0.1);
    set(payBody, { d: `M${x - w} ${y + h}V${top + h * 0.75}Q${x - w} ${top} ${x - w * 0.42} ${top}H${x + w * 0.42}Q${x + w} ${top} ${x + w} ${top + h * 0.75}V${y + h}Z` });
    if (hasPlug) {
      // The plug sits in the wall above until somebody pulls it; then it hangs down at the side.
      const [sx, sy] = [L.pay[0] + u * 0.2, L.pay[1] - h - u * 0.13], off = out(clamp(pay.asleep));
      const [px, py] = [mix(sx, x + w + u * 0.13, off), mix(sy, y + h * 0.9, off)], turn = 180 * off;
      set(socket, { d: `M${sx - u * 0.055} ${sy - u * 0.065}h${u * 0.11}v${u * 0.1}h${-u * 0.11}z`, 'stroke-width': u * 0.018 });
      set(cable, { d: `M${x + u * 0.06} ${top + 2}C${x + u * 0.06} ${top - u * 0.12} ${mix(px, x + w + u * 0.13, off)} ${mix(top - u * 0.02, top - u * 0.2, off)} ${px} ${py + (off < 0.5 ? u * 0.06 : -u * 0.05)}`, 'stroke-width': u * 0.022 });
      set(plug, { transform: `translate(${px} ${py}) rotate(${turn}) scale(${u})`, d: 'M-.04-.005H.04V.055Q.04 .085 0 .085-.04 .085-.04 .055ZM-.026-.045H-.01V0H-.026ZM.01-.045H.026V0H.01Z' });
    }
    const r = u * 0.062, ey = top + u * 0.125;
    face(x, ey, r, u * 0.1, seen.pay, 0, payEyes);
    payLids.forEach((lid, i) => {
      // Never more than half awake.
      const ex = x + (i ? 1 : -1) * u * 0.1, R = r * 1.3, cut = mix(-0.25, 0.96, sleep) * R;
      const wide = Math.sqrt(Math.max(0, R * R - cut * cut));
      set(lid, { d: `M${ex - wide} ${ey + cut}A${R} ${R} 0 ${cut > 0 ? 1 : 0} 1 ${ex + wide} ${ey + cut}Z` });
    });
    set(payShut, { d: [-1, 1].map((s) => `M${x + s * u * 0.1 - r} ${ey}q${r} ${r * 0.9} ${r * 2} 0`).join(''), 'stroke-width': u * 0.02, opacity: pay.asleep > 0.85 ? 1 : 0 });
    payLids.concat(payEyes.flat()).forEach((e) => e.setAttribute('visibility', pay.asleep > 0.85 ? 'hidden' : 'visible'));
    const open = clamp(pay.mouth, 0, 1.3), mh = Math.max(u * 0.016, open * u * 0.155);
    set(payMouth, { x: x - w * 0.74, y: y + u * 0.055 - mh / 2, width: w * 1.48, height: mh, rx: Math.min(mh / 2, u * 0.03) });
    set(paySays, { x, y: y + u * 0.099, 'font-size': u * 0.125, opacity: open > 0.7 ? 1 : 0 });
    set(payName, { x, y: y + u * 0.212, 'font-size': u * (L.small ? 0.058 : 0.063) });
    const n = coins.length;
    while (payButtons.childElementCount < n) el(payButtons, 'circle', { fill: C.yellow });
    while (payButtons.childElementCount > n) payButtons.lastElementChild!.remove();
    [...payButtons.children].forEach((c, i) => set(c, { cx: x + (i - (n - 1) / 2) * u * 0.075, cy: top + u * 0.032, r: u * 0.026 }));
    hung.forEach((k, i) => {
      const [hx, hy] = hookAt(i);
      set(k.g, { transform: `translate(${hx + x - L.pay[0]} ${mix(hy - u * 0.02, L.floor - u * 0.08, k.fall)}) rotate(${k.swing.x - k.fall * 88}) scale(${u * 0.31})` });
    });
  }

  function drawAda() {
    const u = L.H, x = L.ada, y = L.floor - Ada.hop * u, w = u * 0.3, r = w * 0.7, sink = (dip[0].x + dip[1].x) * u * 0.3, top = y - u * 0.93 + sink;
    [0, 1].forEach((i) => {
      const dir = i ? 1 : -1;
      const lift = clamp(Ada.lift[i], 0, 1.2);
      set(adaArms[i], { d: limb([x + dir * w * 0.72, y - u * 0.5 + sink], palm(i), u * (L.small ? mix(0.36, 0.68, lift) : mix(0.6, 0.46, lift)), -dir * mix(1, L.small ? 1 : -1, lift)), 'stroke-width': u * 0.085 });
    });
    set(adaBun, { cx: x - u * 0.02, cy: top - u * 0.05, r: u * 0.085 });
    set(adaBody, { d: `M${x - w} ${y}C${x - w} ${y - u * 0.35} ${x - r} ${y - u * 0.4} ${x - r} ${top + w * 0.72}A${r} ${w * 0.72} 0 0 1 ${x + r} ${top + w * 0.72}C${x + r} ${y - u * 0.4} ${x + w} ${y - u * 0.35} ${x + w} ${y}Z` });
    set(adaHair, { d: `M${x - w * 0.72} ${top + w * 0.8}A${w * 0.72} ${w * 0.8} 0 0 1 ${x + w * 0.72} ${top + w * 0.8}Q${x + w * 0.5} ${top + w * 0.3} ${x - w * 0.1} ${top + w * 0.42}Q${x - w * 0.5} ${top + w * 0.5} ${x - w * 0.72} ${top + w * 0.8}Z` });
    face(x + seen.ada[0] * u * 0.012, top + u * 0.26, u * (0.045 + 0.014 * Ada.joy), w * 0.27, seen.ada, 0, adaEyes);
    const laugh = Ada.joy > 0.5, m = u * mix(0.04, 0.075, Ada.joy), my = top + u * (0.36 + Ada.sad * 0.03);
    set(adaMouth, { d: `M${x - m} ${my}Q${x} ${my + m * mix(mix(0.9, -1, Ada.sad), 2.6, Ada.joy)} ${x + m} ${my}${laugh ? 'Z' : ''}`, fill: laugh ? C.ink : 'none', stroke: laugh ? C.ink : C.cream, 'stroke-width': u * 0.018 });
    set(adaName, { x, y: y - u * 0.16, 'font-size': u * 0.12 });
    const [bx, by] = L.small ? [x - u * 0.2, top - u * 0.27] : [x - u * 0.4, top - u * 0.03], k = Math.max(0.001, S.bubble) * u;
    set(bubble, { transform: `translate(${bx} ${by}) scale(${k})`, d: L.small ? 'M-.22-.1H.2V.09H.12L.12 .17 .02 .09H-.22Z' : 'M-.22-.1H.2V-.02L.27 .07 .16 .09H-.22Z' });
    set(bubbleSays, { x: bx - k * 0.01, y: by + k * 0.027, 'font-size': k * (L.small ? 0.068 : 0.083) });
  }

  function drawTray() {
    const u = L.H, [x, y] = trayAt(), dy = bob.x * u, w = u * 0.27, on = S.tray > 0.01 ? 'visible' : 'hidden';
    for (const g of [trayG, tileG]) g.setAttribute('visibility', on);
    set(trayRope, { d: `M${L.small ? L.w * 0.8 - 4 : x} -4L${x} ${y - u * 0.26 + dy}L${x - w} ${y + dy}M${x} ${y - u * 0.26 + dy}L${x + w} ${y + dy}`, 'stroke-width': Math.max(3, u * 0.016) });
    set(trayBox, { d: `M${x - w * 1.08} ${y + dy}H${x + w * 1.08}L${x + w * 0.98} ${y + dy + u * 0.115}H${x - w * 0.98}Z` });
    set(trayName, { x, y: y + dy + u * 0.077, 'font-size': u * 0.052 });
    // The order: in the hand that brings it, then lying in the tray.
    const hand = hands[L.small ? 1 : 0], from: P = [hand[0].x, hand[1].x - u * 0.05];
    const at = mixP(from, [x - u * 0.02, y + dy - u * 0.075], S.tiled);
    tile.setAttribute('visibility', S.tile > 0.01 ? 'visible' : 'hidden');
    set(tile, { transform: `translate(${at}) rotate(${mix(6, -7, S.tiled)}) scale(${Math.max(0.001, S.tile) * u * 0.34})` });
  }

  function drawAgent() {
    agentG.setAttribute('visibility', A.on ? 'visible' : 'hidden');
    if (!A.on) return;
    const u = L.H, w = u * 0.21, worry = Math.max(peek.door, 0);
    const rad = (A.rot * Math.PI) / 180, bob = Math.abs(Math.sin(A.step * Math.PI)) * u * 0.035;
    const at = ([hx, hy]: P): P => {
      const [X, Y] = [hx * u * A.sx, hy * u * A.sy];
      return [A.x + X * Math.cos(rad) - Y * Math.sin(rad), A.y + L.floor - bob + X * Math.sin(rad) + Y * Math.cos(rad)];
    };
    set(body, { transform: `translate(${A.x} ${A.y + L.floor - bob}) rotate(${A.rot + Math.sin(A.step * Math.PI) * 3}) scale(${A.sx} ${A.sy})` });
    const step = Math.sin(A.step * Math.PI) * u * 0.05;
    legs.forEach((l, i) => set(l, { d: `M${(i ? 1 : -1) * w * 0.45 - w * 0.36} ${bob - Math.max(0, i ? step : -step)}v${-u * 0.1}h${w * 0.72}v${u * 0.1}z` }));
    const top = -u * 0.985;
    set(torso, { d: `M${-w} ${-u * 0.055}V${top + w}A${w} ${w} 0 0 1 ${w} ${top + w}V${-u * 0.055}Z` });
    set(chest, { y: -u * 0.26, 'font-size': u * 0.074 });
    const wide = Math.max(A.wide, 1 + worry * 0.35);
    const look: P = worry > 0.15 ? [0, mix(0, 1, worry)] : seen.agent;
    face(look[0] * u * 0.03, top + u * 0.25 + look[1] * u * 0.028, u * 0.058 * wide, u * 0.078, look, 0, agentEyes);
    const mw = u * 0.04, my = top + u * 0.375, open = worry > 0.5 ? -0.7 : A.mouth;
    set(agentMouth, { d: open < 0 ? `M${-mw * 0.6} ${my}a${mw * 0.6} ${-mw * open} 0 1 0 ${mw * 1.2} 0a${mw * 0.6} ${-mw * open} 0 1 0 ${-mw * 1.2} 0` : `M${-mw} ${my}Q0 ${my + mw * 1.8 * open} ${mw} ${my}`, 'stroke-width': u * 0.018 });
    const [hl, hr] = hands.map(([x, y]) => [x.x, y.x] as P);
    const [sl, sr] = [at([-0.17, -0.47]), at([0.17, -0.47])];
    const far = (a: P, h: P, hold: P | null) => Math.max(u * 0.42, hold ? Math.hypot(h[0] - a[0], h[1] - a[1]) * 1.1 : 0);
    set(limbs[0], { d: limb(sl, hl, far(sl, hl, A.touch), A.touch && !L.small ? 1 : -1), 'stroke-width': u * 0.075 });
    // On a phone the writing is right above: the arm goes round the head, not through it.
    const round = L.small && A.grip && hr[1] < sr[1] - u * 0.4;
    set(limbs[1], { d: round ? `M${sr}C${A.x + u * 0.46} ${sr[1] - u * 0.06} ${A.x + u * 0.4} ${mix(sr[1], hr[1], 0.75)} ${hr}` : limb(sr, hr, far(sr, hr, A.grip), A.grip ? -1 : 1), 'stroke-width': u * 0.075 });
    set(brush, { d: `M${hr[0]} ${hr[1]}l${-u * 0.07} ${-u * 0.1}`, 'stroke-width': u * 0.04, opacity: A.brush > 0.5 ? 1 : 0 });
    if (carry) set(carry.g, { transform: `translate(${hl[0]} ${hl[1] - u * 0.03}) rotate(${carry.swing.x}) scale(${u * 0.31 * clamp(1 - carry.fall, 0.001)})` });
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

  let take = 0; // goes up whenever the visitor starts something new, which stops what was going on
  let pace = 1;
  /** Runs f from 0 to 1. A free one goes on when the visitor pulls something else. */
  function tween(ms: number, f: (t: number) => void, curve = ease, free = false) {
    const mine = take;
    const dead = () => !free && mine !== take;
    if (dead()) return Promise.reject(new Stopped());
    if (reduced()) {
      f(1);
      wake();
      return pause(Math.min(ms, 380), free);
    }
    busy++;
    return new Promise<void>((done, stop) => {
      const t0 = performance.now(), dur = ms * pace;
      const run = (now: number) => {
        const t = clamp((now - t0) / dur);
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
  async function pause(ms: number, free = false) {
    const mine = take;
    busy++;
    await sleep(ms * pace);
    busy--;
    if (!free && mine !== take) throw new Stopped();
  }
  /** Starts something whose end nobody waits for. */
  const aside = (p: Promise<unknown>) => void p.catch(() => {});
  /** Moves any of a character's numbers and pairs to new values together. */
  function pose<T extends object>(who: T, ms: number, to: Partial<T>, curve = ease) {
    const from = { ...who } as Record<string, any>;
    return tween(ms, (t) => {
      for (const k in to) {
        const [a, b] = [from[k], (to as Record<string, any>)[k]];
        (who as Record<string, any>)[k] = typeof b === 'number' ? mix(a, b, t) : Array.isArray(b) && Array.isArray(a) ? mixP(a as P, b as P, t) : b;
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
    const c: Coin = { at: mouthAt(), spin: 0, hand: null, g };
    coinG.prepend(g); // a new coin comes past behind the ones she holds
    coins.push(c);
    return c;
  }
  const hang = (shape: KeyShape, i: number) => {
    const k: Key = { shape, g: drawKey(hooks, shape), fall: 0, swing: new Spring(0, 90, 5) };
    hung[i] = k;
    return k;
  };
  const drop = (k: Key | null) => k?.g.remove();
  const saveKey = (shape: KeyShape) => {
    drop(saved.key);
    saved.key = { shape, g: drawKey(noteG, shape), fall: 0, swing: new Spring(0) };
  };

  const room = {
    /** 1 is the speed for somebody who sees this for the first time. */
    setPace: (p: number) => void (pace = p),
    paid: () => coins.length,
    savedKey: (): KeyShape | null => (S.note > 0.5 ? saved.key?.shape ?? null : null),

    /** The job is finished and Ada has one refund: she can ask again right away. */
    finished() {
      if (busy || !A.on || S.tick < 1 || coins.length !== 1 || hung[0]?.fall) return false;
      take++;
      return true;
    },
    /** Whatever was going on, stop, and get everyone back to the moment before the next pull: Ada paid once
     *  (or not yet), the box still empty. */
    async ready(paid = true) {
      const there = !busy && A.on && !A.y && Math.abs(A.x - L.x) < 2 && !S.tick && !S.tile && !S.tray && coins.length === (paid ? 1 : 0);
      take++;
      if (there) return;
      const quick = !A.on || Math.abs(A.x - L.x) > L.H * 0.4 || A.y > 1;
      if (quick) {
        Object.assign(A, { on: true, y: 0, x: Math.min(A.x, L.w + L.H * 0.3), left: REST.left, right: REST.right });
        if (A.x <= L.x + 1) A.x = L.w + L.H * 0.3;
        handsLoose = false;
      } else letGo();
      drop(carry);
      carry = null;
      paySays.textContent = '';
      const keep = paid ? 1 : 0;
      const extra = coins.slice(keep).map((c) => ({ c, from: c.hand === null ? c.at : inPalm(c.hand) }));
      coins = coins.slice(0, keep).concat(extra.map((e) => e.c));
      for (const { c } of extra) c.hand = null;
      if (coins[0] && paid) coins[0].hand = 1;
      hung.slice(keep).forEach(drop);
      hung = hung.slice(0, keep);
      const [s, a, p, ada, k0] = [{ ...S }, { ...A }, { ...pay }, { ...Ada, lift: [...Ada.lift] }, hung[0]?.fall ?? 0];
      const wantNote = paid && opts.keys !== 'none' ? 1 : 0;
      if (wantNote && hung[0] && saved.key?.shape !== hung[0].shape) {
        saveKey(hung[0].shape);
        s.note = 0;
      }
      pay.look = [0, 0.1];
      await tween(quick ? 430 : 260, (t) => {
        for (const k of ['door', 'tick', 'asks', 'glow', 'night', 'shake', 'heapHop', 'tray', 'tile', 'bubble'] as const) S[k] = s[k] * (1 - t);
        S.moon = S.unwind = 0;
        S.writing = mix(s.writing, 1, t);
        S.note = mix(s.note, wantNote, t);
        Object.assign(A, { x: mix(a.x, L.x, t), step: quick ? t * 4 : 0, rot: mix(a.rot, 0, t), sx: mix(a.sx, 1, t), sy: mix(a.sy, 1, t), wide: mix(a.wide, 1, t), mouth: mix(a.mouth, 0.4, t) });
        if (!quick) Object.assign(A, { left: mixP(a.left, REST.left, t), right: mixP(a.right, REST.right, t) });
        Object.assign(pay, { mouth: p.mouth * (1 - t), asleep: p.asleep * (1 - t), shake: 0, hop: 0 });
        Object.assign(Ada, { joy: mix(ada.joy, paid ? 0.35 : 0, t), sad: mix(ada.sad, 0, t), hop: ada.hop * (1 - t), wave: 0, lift: [ada.lift[0] * (1 - t), mix(ada.lift[1], paid ? 1 : 0, t)] });
        if (hung[0]) hung[0].fall = k0 * (1 - t);
        for (const { c, from } of extra) [c.at, c.spin] = [mixP(from, mouthAt(), t), t * 5];
      }, out);
      for (const { c } of extra) c.g.remove();
      coins = coins.slice(0, keep);
      if (paid && !coins[0]) newCoin().hand = 1;
      if (paid && opts.keys !== 'none' && !hung[0]) {
        saveKey(hang(opts.keys === 'order' ? 'ada' : 0, 0).shape);
        S.note = 1;
      }
      S.tiled = 0;
      Ada.look = paid ? [0.5, -0.6] : [1, -0.1];
      A.step = 0;
    },
    /** Brush up at the empty box. */
    async lift() {
      A.grip = shoulder(1);
      A.brush = 1;
      await pose(A, 320, { grip: boxHand(), look: [0.9, -1], rot: 3, mouth: 0.4 });
    },
    async read() {
      await pose(A, 240, { look: [0.75, -0.9] });
      if (reduced()) return pause(700);
      await tween(620, (t) => (S.glow = Math.sin(t * Math.PI * 2) ** 2), linear);
      S.glow = 0;
    },
    /** Gets the key out: the one it saved, or a new one, which it saves. */
    async takeKey() {
      const old = room.savedKey();
      const shape = old ?? (opts.keys === 'order' ? 'ada' : nextShape++);
      carry = { shape, g: drawKey(carryG, shape), fall: 1, swing: new Spring(0, 90, 6) };
      const mine = carry;
      if (old === null) {
        saveKey(shape);
        S.note = 0;
        aside(tween(420, (t) => (S.note = t), over));
      } else aside(tween(420, (t) => (S.note = 1 + Math.sin(t * Math.PI) * 0.35), linear));
      A.touch = shoulder(-1);
      const from = A.touch;
      await tween(320, (t) => {
        mine.fall = 1 - t;
        A.touch = [from[0], from[1] - t * L.H * 0.2];
        A.look = [-0.9 * t, 0.2];
      }, over);
      return shape;
    },
    async reach() {
      A.touch ??= shoulder(-1);
      if (carry) carry.swing.v = 160;
      pay.look = [1, 0.1];
      await pose(A, 340, { touch: payDoorstep(), look: [-1, -0.2], rot: L.small ? 2 : -4 });
    },
    /** Payments finds this refund among those it made, and says so. */
    async refuse(sameKey: boolean) {
      if (sameKey && hung[0]) {
        hung[0].swing.v = 420;
        pay.look = [-0.6, 1];
      } else pay.look = [0, -1.1];
      await pause(380);
      paySays.textContent = 'PAID';
      pay.look = [1, 0.1];
      aside(tween(420, (t) => (pay.shake = t), linear));
      await tween(260, (t) => (pay.mouth = t), over);
      pay.shake = 0;
      await pause(reduced() ? 700 : 260);
    },
    /** A coin for Ada. Once Payments has let go of it, no crash stops it. */
    async pay() {
      const i = coins.length ? 0 : 1; // the first goes in her right hand on the page's right side
      if (carry) {
        hang(carry.shape, hung[0] ? 1 : 0).swing.v = 260;
        drop(carry);
        carry = null;
      }
      const c = newCoin();
      aside(tween(420, (t) => (Ada.lift[i] = t), over, true));
      aside(tween(520, (t) => ((pay.mouth = Math.sin(t * Math.PI) * 1.25), (pay.hop = Math.sin(t * Math.PI) * 0.03)), linear, true));
      const flight = tween(700, (t) => {
        if (!coins.includes(c)) return;
        const p = mixP(mouthAt(), inPalm(i), t);
        c.at = [p[0], p[1] - Math.sin(t * Math.PI) * L.H * (L.small ? (i ? 0.2 : 0.42) : i ? 0.3 : 0.4)];
        c.spin = Math.PI / 2 + t * Math.PI * 2.5;
      }, linear, true).then(() => {
        if (!coins.includes(c)) return;
        c.hand = i;
        dip[i].v = reduced() ? 0 : 3.4;
        Ada.look = [i ? 0.6 : -0.6, -0.9];
        const [was, joy] = [Ada.joy, i ? 0.35 : 1];
        aside(tween(460, (t) => {
          Ada.joy = mix(was, joy, Math.min(1, t * 2));
          Ada.hop = Math.sin(t * Math.PI) * (i ? 0.04 : 0.13);
        }, linear, true));
      });
      await pose(A, 200, { look: [-1, -0.7] });
      const mine = take;
      busy++;
      await flight;
      busy--;
      if (mine !== take) throw new Stopped();
    },
    async back() {
      drop(carry);
      carry = null;
      if (A.touch) await pose(A, 220, { touch: shoulder(-1), rot: 0 });
      Object.assign(A, { touch: null, left: REST.left });
    },
    async tick() {
      const b = L.box, off: P = [L.H * 0.07, L.H * 0.1];
      const path: P[] = [[b.x + b.s * 0.2, b.y + b.s * 0.5], [b.x + b.s * 0.45, b.y + b.s * 0.78], [b.x + b.s * 1.12, b.y - b.s * 0.16]];
      await tween(340, (t) => {
        S.tick = t;
        const p = t < 0.25 ? mixP(path[0], path[1], t / 0.25) : mixP(path[1], path[2], (t - 0.25) / 0.75);
        A.grip = [p[0] + off[0], p[1] + off[1]];
      });
      await pose(A, 260, { grip: shoulder(1), rot: 0 });
      Object.assign(A, { grip: null, brush: 0, right: REST.right });
    },
    async nod() {
      if (pay.mouth) aside(tween(240, (t) => (pay.mouth = 1 - t)));
      await pose(A, 220, { look: [-0.9, 0], mouth: 1, rot: 0 });
      await pose(A, 130, { sy: 0.93, sx: 1.05 });
      await pose(A, 260, { sy: 1, sx: 1 }, over);
    },
    /** Calls `gone` when the agent has landed at the bottom. */
    async drop(gone = () => {}) {
      take++;
      if (S.tick < 1) S.tick = 0; // half a tick was never saved
      Object.assign(A, { sx: 1, sy: 1 });
      if (!reduced()) aside(tween(260, (t) => (S.shake = 1 - t), out).then(() => (S.shake = 0)));
      await tween(130, (t) => (S.door = t), out);
      letGo();
      // The moment before gravity.
      await pose(A, 120, { look: [0, 1], wide: 1.25, mouth: 0, rot: 0, left: [-0.36, -0.55], right: [0.36, -0.55] }, out);
      await pause(80);
      await pose(A, 100, { look: [0, 0], wide: 1.5, mouth: -1 }, out);
      await pause(150);
      const depth = L.h - L.floor + L.H * 1.3, [l, r] = [A.left, A.right];
      await tween(560, (t) => {
        const k = Math.min(1, t * 4);
        Object.assign(A, { y: depth * t * t, sy: 1 + t * 0.14, sx: 1 - t * 0.1, left: mixP(l, [-0.2, -1.12], k), right: mixP(r, [0.2, -1.12], k) });
      }, linear);
      Object.assign(A, { on: false, brush: 0 });
      drop(carry);
      carry = null;
      S.heap++;
      gone();
      aside(tween(520, (t) => ((S.heapHop = Math.abs(Math.sin(t * Math.PI * 2)) * (1 - t)), (S.shake = reduced() ? 0 : 0.7 * (1 - t) ** 3)), linear));
      await pause(200);
      await tween(220, (t) => (S.door = 1 - t));
    },
    async enter() {
      Object.assign(A, { on: true, x: L.w + L.H * 0.4, y: 0, rot: 0, sx: 1, sy: 1, wide: 1, mouth: 0.4, look: [-0.9, 0], left: REST.left, right: REST.right, brush: 0, touch: null, grip: null });
      handsLoose = false;
      const from = A.x;
      await tween(L.small ? 900 : 1250, (t) => ((A.x = mix(from, L.x, t)), (A.step = t * (L.small ? 4 : 7))), linear);
      A.step = 0;
      await pause(120);
    },
    /** The notes go back to how they were before the key was cut. */
    async rewind() {
      await tween(260, (t) => (S.note = 1 + t * 0.7), out);
      await tween(620, (t) => ((S.unwind = t), (S.note = 1.7 * (1 - t))));
      S.unwind = 0;
    },
    /** A day and an hour go by. Payments keeps keys for a day. */
    async dayPasses() {
      aside(tween(1500, (t) => (S.moon = t), linear));
      await tween(420, (t) => (S.night = t));
      await pause(500);
      const k = hung[0];
      if (k) aside(tween(420, (t) => (k.fall = t * t), linear));
      await pause(180);
      await tween(420, (t) => (S.night = 1 - t));
      S.moon = 0;
    },
    /** Ada wants to know where her money is. */
    async adaAsks() {
      Ada.look = [1, -0.3];
      aside(tween(900, (t) => ((Ada.wave = t), (Ada.lift[1] = 1))));
      aside(tween(700, (t) => (Ada.hop = Math.abs(Math.sin(t * Math.PI * 2)) * 0.07), linear));
      aside(tween(260, (t) => (S.bubble = t), over));
      await pose(A, 300, { look: [-1, 0] });
      await pause(520);
      Ada.wave = 0;
    },
    /** Her message becomes a new job on the wall. */
    async newJob() {
      const s = { ...S };
      await tween(240, (t) => Object.assign(S, { writing: 1 - t, tick: s.tick * (1 - t), note: s.note * (1 - t) }));
      S.tick = S.note = 0;
      await tween(380, (t) => (S.writing = t));
      aside(tween(200, (t) => (S.bubble = 1 - t)));
    },
    async payDown() {
      paySays.textContent = '';
      await tween(520, (t) => Object.assign(pay, { asleep: t, mouth: 0, look: [0, 0.4] }), over);
    },
    /** Knocks, looks round for help, knocks again. */
    async knock() {
      for (let i = 0; i < 2; i++) {
        await tween(560, (t) => {
          const hit = Math.abs(Math.sin(t * Math.PI * 3));
          A.touch = [payDoorstep()[0] + (1 - hit) * L.H * 0.09, payDoorstep()[1]];
          A.rot = -5 * hit;
          pay.hop = hit * 0.02;
          if (carry) carry.swing.v += (hit - 0.5) * 30;
        }, linear);
        pay.hop = 0;
        await pose(A, 200, { look: [0, 0], mouth: 0, rot: 0 });
        await pause(180);
        await pose(A, 160, { look: [-1, -0.2] });
      }
    },
    /** The order goes into the tray, and stays there. */
    async leaveOrder() {
      await room.back();
      const side = L.small ? 'grip' : 'touch';
      aside(tween(420, (t) => (S.tray = t), over));
      aside(tween(400, (t) => (Ada.sad = t)));
      drop(saved.key);
      saved.key = null;
      A.brush = 0;
      A[side] = shoulder(L.small ? 1 : -1);
      await tween(300, (t) => ((S.tile = t), (S.asks = t), (A.look = [mix(A.look[0], 0.6, t), mix(A.look[1], -0.8, t)])), over);
      const to = trayAt();
      await pose(A, 420, { [side]: [to[0] + L.H * (L.small ? 0.02 : 0.08), to[1] - L.H * 0.08], look: [L.small ? 0.3 : -0.9, -1] });
      await tween(120, (t) => (S.tiled = t));
      bob.v = reduced() ? 0 : 1.1;
      Ada.look = [1, -0.2];
      await pose(A, 320, { [side]: shoulder(L.small ? 1 : -1), look: [0, 0] });
      Object.assign(A, { grip: null, touch: null, left: REST.left, right: REST.right });
    },

    addPull(button: HTMLButtonElement, kind: keyof typeof peek, fire: () => void) {
      pulls.push({ kind, pull: new Pull(button, pullG, fire, wake) });
      measure();
    },
    /** One nudge, to show that it can be pulled. */
    beckon(times = 2) {
      if (reduced()) return;
      for (let i = 0; i < times; i++) setTimeout(() => !take && (pulls[0].pull.nudge(), wake()), i * 1300);
    },
  };

  if (opts.start === 'paid') {
    newCoin().hand = 1;
    Ada.lift[1] = 1;
    Ada.joy = 0.35;
    Ada.look = [0.5, -0.6];
    saveKey(hang(opts.keys === 'order' ? 'ada' : 0, 0).shape);
    S.note = 1;
    Object.assign(A, { grip: [0, 0], brush: 1, rot: 3, look: [0.9, -1] }); // measure() puts the hand at the box
  }

  root.addEventListener('pointermove', (e) => look(e), { passive: true });
  root.addEventListener('pointerdown', (e) => look(e), { passive: true });
  root.addEventListener('pointerleave', () => {
    gaze = null;
    wake();
  });
  function look(e: PointerEvent) {
    const r = root.getBoundingClientRect();
    gaze = [e.clientX - r.left, e.clientY - r.top];
    if (!busy) wake();
  }

  new ResizeObserver(measure).observe(root);
  document.fonts.ready.then(measure);
  measure();
  return room;
}
