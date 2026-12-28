// Plays the built page like a visitor, in the Chrome that is already installed: every pull, at phone and desktop
// size, by touch, mouse and keyboard. Fails on a wrong ending, a script error, sideways scrolling or a page that keeps
// moving on its own. Screenshots go to the folder named, if any.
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
  await page.goto('http://localhost:7070/');
  await page.evaluate(() => document.fonts.ready);
  return { page, errors, touch };
}
const coins = (page: Page, room: string) => page.locator(`#${room} svg text`, { hasText: /^\$32$/ }).count();
const ending = async (page: Page, room: string, cause = '') => {
  await page.waitForFunction(([r, c]) => document.getElementById(r)!.dataset.end?.startsWith(c), [room, cause], { timeout: 12_000 }).catch(async () => {
    throw new Error(`${JSON.stringify(page.viewportSize())} ${room} ${cause}: no ending, it says "${await page.locator(`#${room} .say`).innerText()}"`);
  });
  return page.locator(`#${room} h1, #${room} h2`).textContent();
};
async function done(page: Page, errors: string[], name: string) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${name}: scrolls sideways`);
  assert.deepEqual(errors, [], `${name}: script errors`);
  await page.context().close();
  console.log(`${engine} ${name}: fine`);
}

/** Every pull in turn, each ending with the coins its sentence claims. */
async function play(width: number, height: number, still = false) {
  const { page, errors, touch } = await open(width, height, still);
  const name = `${width}x${height}${still ? ' calm' : ''}`;
  const shot = async (what: string) => void (out && (await page.screenshot({ path: `${out}/${width}-${what}${still ? '-calm' : ''}.png` })));
  const pull = async (sel: string) => {
    const b = (await page.locator(`${sel} i`).boundingBox())!;
    const at: [number, number] = [b.x + b.width / 2, b.y + b.height / 2];
    await (touch ? page.touchscreen.tap(...at) : page.mouse.click(...at));
  };
  await page.waitForTimeout(2600);
  await shot('1-first');
  const floors = () => page.evaluate(() => [...document.querySelectorAll('section')].map((e) => Math.round(e.getBoundingClientRect().height)).join());
  const heights = await floors();
  await pull('#drop .lever');
  assert.equal(await ending(page, 'drop'), 'Ada got paid twice.', name);
  assert.equal(await coins(page, 'drop'), 2, name);
  await shot('1-twice');
  for (const [room, wants] of [
    ['usual', { crash: 'Paid once.', save: 'Paid twice.', again: 'Paid twice.', later: 'Paid twice.' }],
    ['holds', { crash: 'Paid once.', save: 'Paid once.', again: 'Paid once.', later: 'Paid once.', down: 'Not paid.' }],
  ] as const) {
    await page.locator(`#${room}`).evaluate((e) => e.scrollIntoView({ block: 'start' }));
    for (const [cause, want] of Object.entries(wants)) {
      await pull(`#${room} [data-cause=${cause}]`);
      assert.equal(await ending(page, room, cause), want, `${name} ${room} ${cause}`);
      assert.equal(await coins(page, room), { 'Not paid.': 0, 'Paid once.': 1, 'Paid twice.': 2 }[want], `${name} ${room} ${cause}: coins`);
      assert.equal(await floors(), heights, `${name} ${room} ${cause}: a floor changed its height`);
      await shot(`${room}-${cause}`);
    }
  }
  await page.locator('#all .cord').click();
  await page.waitForTimeout(700);
  await shot('heaps-falling');
  await page.waitForTimeout(4200);
  const before = await page.evaluate(() => (window as any).frames_);
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => (window as any).frames_), before, `${name}: still drawing while nothing happens`);
  await shot('heaps');
  await done(page, errors, name);
}

/** By keyboard alone, and pulling faster than anything can finish. */
async function impatient() {
  const { page, errors } = await open(1280, 800);
  for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
  for (let i = 0; i < 12; i++) await page.keyboard.press(i % 3 ? 'Enter' : 'Space', { delay: 20 });
  assert.equal(await ending(page, 'drop'), 'Ada got paid twice.');
  assert.equal(await coins(page, 'drop'), 2);
  const cords = page.locator('#holds .cord');
  for (let i = 0; i < 14; i++) {
    await cords.nth((i * 3) % 5).press('Enter');
    await page.waitForTimeout((i * 97) % 400);
  }
  await cords.nth(4).press('Enter');
  assert.equal(await ending(page, 'holds', 'down'), 'Not paid.');
  await cords.nth(1).press('Enter');
  assert.equal(await ending(page, 'holds', 'save'), 'Paid once.');
  assert.equal(await coins(page, 'holds'), 1);
  // A cord reached by Tab brings its whole floor along.
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('#usual .cord').first().focus();
  for (const room of ['usual', 'holds']) {
    const box = () => page.locator(`#${room}`).evaluate((e) => [e.getBoundingClientRect().top, e.querySelector('.ground')!.getBoundingClientRect().top, innerHeight]);
    const [top, floor, height] = await box();
    assert.ok(top > -2 && floor < height, `${room}: the scene is out of view (${top}, ${floor})`);
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  }
  await done(page, errors, 'keyboard, very fast');
}

/** Dragged halfway and let go: nothing happened. Dragged all the way: it did. */
async function drag() {
  const { page, errors } = await open(1440, 900);
  await page.waitForTimeout(2600);
  const b = (await page.locator('#drop .lever i').boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 25, y + 4, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('h1').textContent(), 'Drop the AI agent.');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 70, y + 20, { steps: 6 });
  await page.mouse.up();
  assert.equal(await ending(page, 'drop'), 'Ada got paid twice.');
  // Let go outside the window: the next key press still counts.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 12, y - 30, { steps: 4 });
  await page.mouse.move(x, -40, { steps: 4 });
  await page.mouse.up();
  await page.evaluate(() => delete document.getElementById('drop')!.dataset.end);
  await page.locator('#drop .lever').press('Enter');
  assert.equal(await ending(page, 'drop'), 'Ada got paid twice.');
  await done(page, errors, 'dragged');
}

/** A thumb on the knob pulls. Anywhere else on the cords or the lever it scrolls the page. */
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
  for (const [sel, floor] of [['#usual .cord:nth-child(2)', 'usual'], ['#drop .lever', 'drop']]) {
    const start = await page.evaluate((id) => (document.getElementById(id)!.scrollIntoView(), scrollY), floor);
    const [box, knob] = [(await page.locator(sel).boundingBox())!, (await page.locator(`${sel} i`).boundingBox())!];
    await swipe(knob.x + knob.width / 2, knob.y + knob.height / 2, -90);
    assert.equal(await page.evaluate(() => scrollY), start, `${sel}: the knob scrolls`);
    await swipe(box.x + box.width / 2, box.y + box.height - 8, -90);
    assert.ok((await page.evaluate(() => scrollY)) > start + 40, `${sel}: the rest doesn't scroll`);
  }
  await done(page, errors, 'thumb');
}

async function sizes() {
  for (const [w, h] of [[320, 568], [360, 640], [844, 390], [768, 1024], [1024, 600], [1920, 1080]]) {
    const { page, errors } = await open(w, h);
    if (out) await page.screenshot({ path: `${out}/${w}x${h}-all.png`, fullPage: true });
    await done(page, errors, `${w}x${h}`);
  }
}

// Three at a time: more would only measure how busy the machine is.
const work = [() => play(390, 844), () => play(1440, 900), sizes, () => play(1280, 720), () => play(390, 664, true), impatient, drag, thumb];
await Promise.all([0, 1, 2].map(async () => {
  for (let next; (next = work.shift()); ) await next();
}));
await browser.close();
await server.close();
process.exit(0);
