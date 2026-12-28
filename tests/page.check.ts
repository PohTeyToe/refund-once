// Plays the built page like a visitor, in the Chrome that is already installed: every story, at phone and desktop
// size, by touch, mouse and keyboard. Fails on a wrong ending, a script error, sideways scrolling, a floor that
// changes its height or a page that keeps moving on its own. Screenshots go to the folder named, if any.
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
const ending = async (page: Page, room: string) => {
  await page.waitForFunction((r) => document.getElementById(r)!.dataset.end, room, { timeout: 14_000 }).catch(async () => {
    throw new Error(`${JSON.stringify(page.viewportSize())} ${room}: no ending, it says "${await page.locator(`#${room} .say`).innerText()}"`);
  });
  return page.locator(`#${room} h1, #${room} h2`).textContent();
};
async function done(page: Page, errors: string[], name: string) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${name}: scrolls sideways`);
  assert.deepEqual(errors, [], `${name}: script errors`);
  await page.context().close();
  console.log(`${engine} ${name}: fine`);
}

/** What can be done on each floor, in order, and how it ends. */
const STORY = [
  ['crash', 'lever', 'Ada got paid twice.', 2],
  ['request', 'lever', 'Paid once.', 1],
  ['again', 'bubble', 'Paid twice.', 2],
  ['order', 'bubble', 'Paid once.', 1],
  ['down', 'plug', 'Not paid.', 0],
] as const;
const middle = async (page: Page, room: string, what: string): Promise<[number, number]> => {
  const b = (await page.locator(`#${room} .${what}${what === 'bubble' ? '' : ' i'}`).boundingBox())!;
  return [b.x + b.width / 2, b.y + b.height / 2];
};

/** The whole page in turn, each story ending with the coins its sentence claims. */
async function play(width: number, height: number, still = false) {
  const { page, errors, touch } = await open(width, height, still);
  const name = `${width}x${height}${still ? ' calm' : ''}`;
  const shot = async (what: string) => void (out && (await page.screenshot({ path: `${out}/${width}-${what}${still ? '-calm' : ''}.png` })));
  const floors = () => page.evaluate(() => [...document.querySelectorAll('section')].map((e) => Math.round(e.getBoundingClientRect().height)).join());
  const heights = await floors();
  for (const [room, what, says, paid] of STORY) {
    await page.locator(`#${room}`).evaluate((e) => e.scrollIntoView({ block: 'start' }));
    await page.locator(`#${room} .${what}`).waitFor();
    await page.waitForTimeout(400);
    const at = await middle(page, room, what);
    const before = await page.locator(`#${room} :is(h1, h2)`).textContent();
    await (touch ? page.touchscreen.tap(...at) : page.mouse.click(...at));
    await page.waitForFunction(([r, was]) => document.querySelector(`#${r} :is(h1, h2)`)!.textContent !== was, [room, before], { timeout: 400 }).catch(() => assert.fail(`${name} ${room}: the words don't answer the press`));
    assert.equal(await ending(page, room), says, `${name} ${room}`);
    // Finished: nothing left that looks like something to press, but a quiet way to see it again.
    assert.equal(await page.locator(`#${room} button:enabled:visible`).allTextContents().then((t) => t.join()), 'Replay', `${name} ${room}`);
    assert.equal(await coins(page, room), paid, `${name} ${room}: coins`);
    assert.equal(await floors(), heights, `${name} ${room}: a floor changed its height`);
    await shot(room);
  }
  await page.waitForTimeout(5000);
  const before = await page.evaluate(() => (window as any).frames_);
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => (window as any).frames_), before, `${name}: still drawing while nothing happens`);
  await done(page, errors, name);
}

/** By keyboard alone, pressing far too often, and then once more from the start. */
async function impatient() {
  const { page, errors } = await open(1280, 800);
  for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 12; i++) await page.keyboard.press(i % 3 ? 'Enter' : 'Space', { delay: 20 });
    assert.equal(await page.evaluate(() => document.activeElement!.className), 'say', 'the keyboard lost its place');
    assert.equal(await ending(page, 'crash'), 'Ada got paid twice.');
    assert.equal(await coins(page, 'crash'), 2);
    assert.equal(await page.evaluate(() => document.activeElement!.textContent), 'Replay');
    await page.keyboard.press('Enter');
    await page.locator('#crash .lever:enabled:focus').waitFor();
    assert.equal(await coins(page, 'crash'), 1);
    assert.equal(await page.locator('h1').textContent(), 'Drop the AI agent.');
  }
  // What Tab reaches brings its whole floor along.
  for (const room of ['request', 'again', 'order', 'down']) {
    for (let i = 0; i < 4 && !(await page.locator(`#${room} :focus`).count()); i++) await page.keyboard.press('Tab');
    await page.waitForTimeout(150);
    const [top, floor, height] = await page.locator(`#${room}`).evaluate((e) => [e.querySelector('.wall')!.getBoundingClientRect().top, e.querySelector('.ground')!.getBoundingClientRect().top, innerHeight]);
    assert.ok(top > -2 && floor < height, `${room}: the scene is out of view (${top}, ${floor} of ${height})`);
  }
  await done(page, errors, 'keyboard, very fast');
}

/** Dragged halfway and let go: nothing happened. Dragged all the way: it did. */
async function drag() {
  const { page, errors } = await open(1440, 900);
  const [x, y] = await middle(page, 'crash', 'lever');
  const move = async (dx: number, dy: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
  };
  await move(25, 4);
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('h1').textContent(), 'Drop the AI agent.');
  await move(70, 20);
  await page.mouse.up();
  assert.equal(await ending(page, 'crash'), 'Ada got paid twice.');
  // Let go outside the window: the next key press still counts.
  await page.locator('#crash .replay').click();
  await page.locator('#crash .lever:enabled').waitFor();
  await move(-12, -30);
  await page.mouse.move(x, -40, { steps: 4 });
  await page.mouse.up();
  await page.locator('#crash .lever').press('Enter');
  assert.equal(await ending(page, 'crash'), 'Ada got paid twice.');
  await done(page, errors, 'dragged');
}

/** A thumb on the knob pulls. Anywhere else it scrolls the page. */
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
  for (const [room, what] of [['crash', 'lever'], ['down', 'plug']]) {
    const start = await page.evaluate((id) => (document.getElementById(id)!.scrollIntoView(), scrollY), room);
    const box = (await page.locator(`#${room} .${what}`).boundingBox())!;
    await swipe(...(await middle(page, room, what)), -90);
    assert.equal(await page.evaluate(() => scrollY), start, `${what}: the knob scrolls`);
    await (what === 'lever' ? swipe(box.x + box.width / 2, box.y + box.height - 8, -90) : swipe(box.x + 14, box.y + box.height / 2, -90));
    assert.ok((await page.evaluate(() => scrollY)) > start + 40, `${what}: the rest doesn't scroll`);
  }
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
    await done(page, errors, `${w}x${h}`);
  }
}

// Three at a time: more would only measure how busy the machine is.
const work = [() => play(390, 844), () => play(1440, 900), sizes, () => play(1280, 720), () => play(390, 664, true), impatient, drag, thumb, programmers];
await Promise.all([0, 1, 2].map(async () => {
  for (let next; (next = work.shift()); ) await next();
}));
await browser.close();
await server.close();
process.exit(0);
