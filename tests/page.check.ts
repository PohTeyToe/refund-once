// Watches and uses the built page like a visitor, in the Chrome that is already installed: every scene playing by itself,
// stopped at many moments and taken over, by touch, mouse and keyboard. Fails on a wrong ending, two scenes moving at
// once, a script error, sideways scrolling, a floor that changes its height or a page that keeps moving.
// Screenshots go to the folder named, if any.
//   npm run build && node tests/page.check.ts [folder]
// BROWSER=firefox or webkit runs it there instead; BROWSER_PATH points at a browser of your own.
import assert from 'node:assert/strict';
import playwright, { type Page } from 'playwright-core';
import { preview } from 'vite';

const out = process.argv[2];
const engine = (process.env.BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';
const server = await preview({ preview: { port: 7070 } });
const executablePath = process.env.BROWSER_PATH;
const browser = await playwright[engine].launch({ executablePath, channel: engine === 'chromium' && !executablePath ? 'chrome' : undefined });

/** Notes in the page what moves, and what a screen reader is told. */
const WATCH = () => {
  const seen = ((window as any).seen_ = { together: [] as string[], told: [] as string[] });
  document.addEventListener('DOMContentLoaded', () => {
    if (!document.getElementById('result')) return;
    let playing = false;
    let round = new Map<string, { from: number; to: number }>();
    for (const s of document.querySelectorAll('section.room'))
      new MutationObserver(() => {
        const now = performance.now();
        round.set(s.id, { from: round.get(s.id)?.from ?? now, to: now });
      }).observe(s.querySelector('svg')!, { attributes: true, subtree: true });
    setInterval(() => {
      // Two that moved side by side for a while, not one that stopped and then the other. Until the first scene plays,
      // all of them are being drawn.
      const [a, b] = [...round];
      if (playing && b && Math.min(a[1].to, b[1].to) - Math.max(a[1].from, b[1].from) > 50) seen.together.push(`${a[0]} and ${b[0]} at ${Math.round(performance.now())}`);
      playing ||= !!document.querySelector('[data-state=running]');
      round = new Map();
    }, 200);
    new MutationObserver(() => seen.told.push(document.getElementById('result')!.textContent!)).observe(document.getElementById('result')!, { childList: true });
  });
};

async function open(width: number, height: number, still = false) {
  const touch = width < 760;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: still ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript(() => {
    const raf = requestAnimationFrame;
    (window as any).frames_ = 0;
    window.requestAnimationFrame = (f) => ((window as any).frames_++, raf(f));
  });
  await page.addInitScript(WATCH);
  await page.goto('http://localhost:7070/');
  await page.evaluate(() => document.fonts.ready);
  return { page, errors, touch };
}
const SCENES = [
  { id: 'crash', what: 'lever', says: 'Ada got paid twice.', paid: 2 },
  { id: 'request', what: 'lever', says: 'Paid once.', paid: 1 },
  { id: 'again', what: 'bubble', says: 'Paid twice.', paid: 2 },
  { id: 'order', what: 'bubble', says: 'Paid once.', paid: 1 },
  { id: 'down', what: 'plug', says: 'Not paid.', paid: 0 },
] as const;
type Scene = (typeof SCENES)[number];
const state = (page: Page, id: string) => page.locator(`#${id}`).getAttribute('data-state');
const picture = (page: Page, id: string) => page.locator(`#${id} svg`).evaluate((e) => e.outerHTML);
const show = (page: Page, id: string) => page.locator(`#${id}`).evaluate((e) => e.scrollIntoView({ block: 'start' }));
const until = (page: Page, id: string, want: string, timeout = 30_000) =>
  page.waitForFunction(([i, w]) => document.getElementById(i)!.dataset.state === w, [id, want], { timeout }).catch(async () => {
    throw new Error(`${JSON.stringify(page.viewportSize())} ${id}: not ${want} but ${await state(page, id)}, it says "${await page.locator(`#${id} .say`).innerText()}"`);
  });
/** The words, the coins in the picture and what is left to press all say the same. */
async function ended(page: Page, s: Scene, name: string) {
  await until(page, s.id, 'done');
  assert.equal(await page.locator(`#${s.id} h2`).textContent(), s.says, name);
  assert.equal(await page.locator(`#${s.id} svg text`, { hasText: /^\$32$/ }).count(), s.paid, `${name}: coins`);
  assert.equal((await page.locator(`#${s.id} button:enabled:visible`).allTextContents()).join(), 'Play again,Try it', name);
  assert.ok(await page.locator(`#${s.id} .next`).isVisible(), `${name}: nothing shows that it goes on`);
  // Settled means ticked. Only an order that waits for a person keeps its box empty.
  const boxes = await page.locator(`#${s.id} .wall:visible .box`).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')).join());
  assert.equal(boxes, { crash: 'ticked', request: 'ticked', again: 'ticked,ticked', order: 'ticked,ticked', down: 'not ticked' }[s.id], `${name}: boxes`);
}
const middle = async (page: Page, id: string, what: string): Promise<[number, number]> => {
  const b = (await page.locator(`#${id} .${what}${what === 'bubble' ? '' : ' i'}`).boundingBox())!;
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const press = (page: Page, touch: boolean, at: [number, number]) => (touch ? page.touchscreen.tap(...at) : page.mouse.click(...at));
async function done(page: Page, errors: string[], name: string) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${name}: scrolls sideways`);
  assert.deepEqual(await page.evaluate(() => (window as any).seen_.together), [], `${name}: two scenes moved at once`);
  assert.deepEqual(errors, [], `${name}: script errors`);
  await page.context().close();
  console.log(`${engine} ${name}: fine`);
}

/** The buttons and what comes next never lie on the words, whatever they say, nor over the pit. */
const crossing = (page: Page, id: string) =>
  page.locator(`#${id}`).evaluate((root) => {
    const boxes = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return { text: e.textContent!, r: range.getBoundingClientRect() };
    }).filter((b) => b.r.width);
    const all = [...boxes('h2'), ...boxes('.line'), ...boxes('.controls button'), ...boxes('.next')];
    const hit = all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom - 3 && b.r.top < a.r.bottom - 3).map((b) => `"${a.text}" and "${b.text}"`));
    const pit = root.classList.contains('solid') ? null : [root.querySelector('.ground.left')!.getBoundingClientRect().right, root.querySelector('.ground.right')!.getBoundingClientRect().left];
    return hit.concat(pit ? all.filter((a) => a.r.right > pit[0] + 1 && a.r.left < pit[1] - 1).map((a) => `"${a.text}" and the pit`) : []);
  });

/** Nobody touches anything but the scroll wheel: every scene plays once, ends right and stays so. */
async function watch(width: number, height: number) {
  const { page, errors } = await open(width, height);
  const name = `${width}x${height} only watched`, t0 = Date.now();
  const heights = () => page.evaluate(() => [...document.querySelectorAll('section')].map((e) => Math.round(e.getBoundingClientRect().height)).join());
  const before = await heights();
  for (const s of SCENES) {
    if (s.id !== 'crash') await show(page, s.id);
    await until(page, s.id, 'running', 3000);
    assert.equal(await page.locator(`#${s.id} .toggle`).textContent(), 'Pause', name);
    await ended(page, s, `${name} ${s.id}`);
    assert.deepEqual(await crossing(page, s.id), [], `${name} ${s.id}`);
    if (s.id === 'crash') console.log(`${engine} ${name}: the first story took ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    if (out) await page.screenshot({ path: `${out}/${width}-${s.id}.png` });
  }
  assert.equal(await heights(), before, `${name}: a floor changed its height`);
  const told: string[] = await page.evaluate(() => (window as any).seen_.told);
  assert.deepEqual(told.map((t) => t.split('. ')[0] + '.'), SCENES.map((s) => s.says), `${name}: told more or less than each ending once`);
  await page.waitForTimeout(400);
  const frames = await page.evaluate(() => (window as any).frames_);
  await show(page, 'again');
  await page.waitForTimeout(900);
  assert.equal(await state(page, 'again'), 'done', `${name}: it played twice`);
  assert.ok((await page.evaluate(() => (window as any).frames_)) - frames < 12, `${name}: still drawing while nothing happens`);
  await done(page, errors, name);
}

/** Stops a scene after some time, sees that it stands still, and then goes on, starts over or pulls. */
async function stopAt(width: number, height: number, s: Scene, moments: number[]) {
  const { page, errors, touch } = await open(width, height);
  const name = `${width}x${height} ${s.id} stopped at`;
  for (const [n, ms] of moments.entries()) {
    if (n) await page.reload();
    await show(page, s.id);
    await until(page, s.id, 'running', 3000);
    await page.waitForTimeout(ms);
    // On Ada herself: nothing there to press.
    const box = (await page.locator(`#${s.id} svg`).boundingBox())!;
    await press(page, touch, [box.x + width * 0.13, box.y + (await page.locator(`#${s.id} .ground.left`).evaluate((e) => (e as HTMLElement).offsetTop)) - 30]);
    await until(page, s.id, 'stopped', 1000);
    await page.waitForTimeout(80);
    const still = await picture(page, s.id);
    await page.waitForTimeout(450);
    assert.equal(await picture(page, s.id), still, `${name} ${ms}: it still moves`);
    const control = page.locator(`#${s.id} .${s.what}`);
    if (await control.isEnabled()) await press(page, touch, await middle(page, s.id, s.what));
    else if (n % 2) await page.locator(`#${s.id} .toggle`).click();
    else {
      await page.locator(`#${s.id} .over`).click();
      await until(page, s.id, 'ready', 3000);
      await page.waitForTimeout(700);
      assert.equal(await state(page, s.id), 'ready', `${name} ${ms}: it went off by itself`);
      await press(page, touch, await middle(page, s.id, s.what));
    }
    await ended(page, s, `${name} ${ms}`);
  }
  await page.locator(`#${s.id} .toggle`).click();
  await ended(page, s, `${name} and played again`);
  await page.locator(`#${s.id} .over`).click();
  await until(page, s.id, 'ready', 3000);
  await page.waitForTimeout(900);
  await press(page, touch, await middle(page, s.id, s.what));
  await ended(page, s, `${name} and tried by hand`);
  await done(page, errors, `${name} ${moments}`);
}

/** Pulled straight away, without stopping first, while it is still getting there. The words answer at once. */
async function pullEarly() {
  const { page, errors, touch } = await open(390, 844);
  for (const ms of [0, 700, 1900]) {
    if (ms) await page.reload();
    await page.waitForTimeout(ms);
    await press(page, touch, await middle(page, 'crash', 'lever'));
    await page.waitForFunction(() => document.querySelector('#crash h2')!.textContent === 'Crash.', null, { timeout: 500 });
    await ended(page, SCENES[0], `pulled at ${ms}`);
  }
  await done(page, errors, 'pulled early');
}

async function scrolling() {
  const { page, errors } = await open(1280, 720);
  await until(page, 'crash', 'running', 3000);
  await page.mouse.move(640, 300);
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, 110);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(900);
  assert.equal((await Promise.all(SCENES.map((s) => state(page, s.id)))).join(), 'running,fresh,fresh,fresh,fresh', 'scrolling past started something');
  // Away in the middle and back: it waited.
  await show(page, 'request');
  await until(page, 'request', 'running', 3000);
  await page.waitForTimeout(3600);
  await show(page, 'again');
  await until(page, 'again', 'running', 3000);
  const waits = await picture(page, 'request');
  await page.waitForTimeout(700);
  assert.equal(await picture(page, 'request'), waits, 'it went on out of sight');
  await ended(page, SCENES[2], 'scrolling');
  await show(page, 'request');
  await ended(page, SCENES[1], 'scrolled back');
  // Pause is for the scenes after it too, until somebody presses play.
  await show(page, 'order');
  await until(page, 'order', 'running', 3000);
  await page.locator('#order .toggle').click();
  await show(page, 'down');
  await page.waitForTimeout(1100);
  assert.equal(await state(page, 'down'), 'fresh', 'Pause held only one scene');
  await page.locator('#down .toggle').click();
  await ended(page, SCENES[4], 'after Pause');
  await done(page, errors, 'scrolling and Pause');
}

/** Tabs can't be hidden for real in a headless browser, so the page is told that it is. */
async function hidden() {
  const { page, errors } = await open(1024, 768);
  const hide = (on: boolean) =>
    page.evaluate((on) => {
      Object.defineProperty(document, 'hidden', { value: on, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, on);
  await page.addInitScript(() => Object.defineProperty(document, 'hidden', { value: true, configurable: true }));
  await page.reload();
  await page.waitForTimeout(1300);
  assert.equal(await state(page, 'crash'), 'fresh', 'it plays in a hidden tab');
  await hide(false);
  await until(page, 'crash', 'running', 3000);
  await page.waitForTimeout(2500);
  await hide(true);
  await page.waitForTimeout(80);
  const still = await picture(page, 'crash');
  await page.waitForTimeout(700);
  assert.equal(await picture(page, 'crash'), still, 'it goes on in a hidden tab');
  await hide(false);
  await ended(page, SCENES[0], 'shown again');
  await done(page, errors, 'hidden tab');
}

async function slow() {
  if (engine !== 'chromium') return;
  const { page, errors } = await open(390, 844);
  await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 10 });
  await page.reload();
  await until(page, 'crash', 'running', 8000);
  await page.waitForTimeout(1500);
  await page.touchscreen.tap(50, 400);
  await until(page, 'crash', 'stopped', 2000);
  await page.touchscreen.tap(...(await middle(page, 'crash', 'lever')));
  await ended(page, SCENES[0], 'slow device');
  await show(page, 'down');
  await ended(page, SCENES[4], 'slow device');
  await done(page, errors, 'slow device');
}

/** Less motion: every scene is there as it ended. */
async function calm() {
  const { page, errors } = await open(390, 664, true);
  await page.waitForFunction(() => document.querySelectorAll('[data-state=done]').length === 5, null, { timeout: 3000 });
  for (const s of SCENES) await ended(page, s, `calm ${s.id}`);
  assert.deepEqual(await page.evaluate(() => (window as any).seen_.told), [], 'calm: read out before anybody got there');
  await page.waitForTimeout(300);
  const frames = await page.evaluate(() => (window as any).frames_);
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => (window as any).frames_), frames, 'calm: it moves');
  await page.locator('#crash .toggle').click();
  await page.waitForTimeout(600);
  await ended(page, SCENES[0], 'calm, played again');
  await done(page, errors, 'less motion');
}

async function keys() {
  const { page, errors } = await open(1280, 800);
  const focus = () => page.evaluate(() => document.activeElement!.textContent);
  await until(page, 'crash', 'running', 3000);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  assert.equal(await state(page, 'crash'), 'running', 'an arrow only scrolls');
  await page.evaluate(() => scrollTo(0, 0));
  await page.keyboard.press('Space');
  await until(page, 'crash', 'stopped', 1000);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => scrollY), 0, 'Space scrolled away');
  await page.locator('#crash .lever').focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('Enter', { delay: 15 });
  // Twelve presses: the first pulled, the others landed on Pause and Go on.
  assert.ok(['Pause', 'Go on'].includes((await focus())!), 'the keyboard lost its place');
  if ((await state(page, 'crash')) === 'stopped') await page.keyboard.press('Enter');
  await ended(page, SCENES[0], 'by keyboard');
  assert.equal(await focus(), 'Play again');
  for (const id of ['request', 'again', 'order', 'down']) {
    for (let i = 0; i < 4 && !(await page.locator(`#${id} :focus`).count()); i++) await page.keyboard.press('Tab');
    await page.waitForTimeout(250);
    const [top, floor, height] = await page.locator(`#${id}`).evaluate((e) => [e.querySelector('.wall')!.getBoundingClientRect().top, e.querySelector('.ground')!.getBoundingClientRect().top, innerHeight]);
    assert.ok(top > -2 && floor < height, `${id}: the scene is out of view (${top}, ${floor} of ${height})`);
  }
  await done(page, errors, 'keyboard');
}

/** Pulled halfway and let go: it stands still with the lever up. All the way: it goes on. */
async function drag() {
  const { page, errors } = await open(1440, 900);
  await until(page, 'crash', 'running', 3000);
  await page.waitForTimeout(900);
  const [x, y] = await middle(page, 'crash', 'lever');
  const move = async (dx: number, dy: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
  };
  await move(25, 4);
  await until(page, 'crash', 'stopped', 1000);
  await page.mouse.up();
  await page.waitForTimeout(500);
  assert.equal(await state(page, 'crash'), 'stopped');
  await move(-12, -30);
  await page.mouse.move(x, -40, { steps: 4 });
  await page.mouse.up();
  await move(70, 20);
  await page.mouse.up();
  await ended(page, SCENES[0], 'dragged');
  await done(page, errors, 'dragged');
}

/** A thumb that scrolls doesn't stop the scene, one that taps does. On the knob it pulls instead of scrolling. */
async function thumb() {
  if (engine !== 'chromium') return;
  const { page, errors } = await open(390, 844);
  const cdp = await page.context().newCDPSession(page);
  const swipe = async (x: number, y: number, by: number) => {
    const at = (y: number) => [{ x, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(y) });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y + (by * i) / 10) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
  };
  await until(page, 'crash', 'running', 3000);
  await swipe(60, 600, -90);
  assert.ok((await page.evaluate(() => scrollY)) > 40, "it doesn't scroll");
  assert.equal(await state(page, 'crash'), 'running', 'scrolling stopped the scene');
  await page.evaluate(() => scrollTo(0, 0));
  await page.touchscreen.tap(60, 600);
  await until(page, 'crash', 'stopped', 1000);
  await swipe(...(await middle(page, 'crash', 'lever')), -90);
  assert.equal(await page.evaluate(() => scrollY), 0, 'the knob scrolls');
  await done(page, errors, 'thumb');
}

/** The part for programmers: closed at first, opened by keyboard or by its own link. */
async function programmers() {
  const { page, errors } = await open(1280, 800);
  const code = page.locator('#programmers code');
  assert.equal(await code.isVisible(), false);
  await page.locator('#programmers summary').press('Enter');
  assert.equal(await code.isVisible(), true);
  assert.ok((await page.locator('#counts').textContent())!.includes(' agent runs with no key'));
  await page.goto('about:blank');
  await page.goto('http://localhost:7070/#programmers');
  await code.waitFor();
  const { top } = await page.locator('#programmers').evaluate((e) => e.getBoundingClientRect().toJSON());
  assert.ok(top > -2 && top < 800, `its own link doesn't lead there (${top})`);
  await done(page, errors, 'for programmers');
}

async function sizes() {
  for (const [w, h] of [[320, 568], [360, 640], [844, 390], [768, 1024], [1024, 768], [1024, 600], [1920, 1080]]) {
    const { page, errors } = await open(w, h);
    if (out) await page.screenshot({ path: `${out}/${w}x${h}-all.png`, fullPage: true });
    for (const { id } of SCENES) {
      // At its beginning, and then with everything visible that there can be.
      assert.deepEqual(await crossing(page, id), [], `${w}x${h} ${id}`);
      await page.locator(`#${id}`).evaluate((e) => {
        for (const b of e.querySelectorAll<HTMLElement>('.controls button')) b.hidden = false;
        e.querySelector('.toggle')!.textContent = 'Play again';
        e.querySelector('.over')!.textContent = 'Try it';
        e.querySelector('.next')!.classList.add('there');
      });
      assert.deepEqual(await crossing(page, id), [], `${w}x${h} ${id}, all there`);
    }
    await done(page, errors, `${w}x${h}`);
  }
}

// Three at a time: more would only measure how busy the machine is.
const [crash, request, again, order, down] = SCENES;
const work = [
  () => watch(1440, 900),
  () => watch(390, 844),
  () => stopAt(390, 844, crash, [300, 2300, 3300, 4300]),
  () => stopAt(1440, 900, crash, [5300, 6200, 7500, 9500, 12800]),
  scrolling,
  () => stopAt(390, 844, request, [1000, 4200, 8300, 11500]),
  () => stopAt(1280, 720, again, [1500, 2700, 4200, 5000, 7900]),
  () => stopAt(390, 844, order, [2600, 5600]),
  () => stopAt(1440, 900, down, [1500, 3600, 5800, 7600]),
  hidden,
  slow,
  pullEarly,
  calm,
  keys,
  drag,
  thumb,
  programmers,
  sizes,
];
await Promise.all([0, 1, 2].map(async () => {
  for (let next; (next = work.shift()); ) await next();
}));
await browser.close();
await server.close();
process.exit(0);
