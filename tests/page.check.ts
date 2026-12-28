// Plays the built page like a visitor, at phone and desktop size, by touch, mouse and keyboard, in the Chrome that is
// already installed. Fails on a wrong ending, a script error, sideways scrolling, or anything that moves while it is
// out of view, hidden, paused or not wanted. Screenshots go to the folder named, if any.
//   npm run build && node tests/page.check.ts [folder]
// BROWSER=firefox or webkit runs it there instead; BROWSER_PATH points at a browser of your own.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import playwright, { type Page } from 'playwright-core';
import { preview } from 'vite';
import { answer, ASKS, ending } from '../src/answers.ts';
import { ACCIDENTS, pageData } from '../src/page-data.ts';

const out = process.argv[2];
const engine = (process.env.BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';
const server = await preview({ preview: { port: { chromium: 7070, firefox: 7071, webkit: 7072 }[engine], strictPort: true } });
const url = server.resolvedUrls!.local[0];
const executablePath = process.env.BROWSER_PATH;
const browser = await playwright[engine].launch({ executablePath, channel: engine === 'chromium' && !executablePath ? 'chrome' : undefined });
const json = (f: string) => JSON.parse(readFileSync(new URL(`../data/frameworks/${f}`, import.meta.url), 'utf8'));
const { robots } = pageData(json('results.json'), json('cases.json'));

type Open = { page: Page; errors: string[]; touch: boolean; name: string; press: (sel: string) => Promise<void> };
async function open(width: number, height: number, still = false, hash = ''): Promise<Open> {
  const touch = width < 760;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, reducedMotion: still ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.addInitScript((still) => {
    const raf = requestAnimationFrame;
    (window as any).frames_ = 0;
    window.requestAnimationFrame = (f) => ((window as any).frames_++, raf(f));
    // The smallest words drawn inside a picture, in pixels on the screen. The dollar sign is a drawing.
    const small = ((window as any).drawn = {} as Record<string, number>), write = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text: string, ...at: [number, number]) {
      const { b, d } = this.getTransform(), px = (parseFloat(this.font.match(/([\d.]+)px/)![1]) * Math.hypot(b, d)) / (this.canvas.width / (this.canvas.clientWidth || Infinity));
      // In a still picture the last drawing counts: WebKit draws a few times while its window finds its size.
      if (text !== '$' && this.canvas.clientWidth) small[text] = still ? px : Math.min(small[text] ?? Infinity, px);
      return write.call(this, text, ...at);
    };
    // Every round the visitor is told about, in order.
    (window as any).said = [];
    addEventListener('DOMContentLoaded', () => new MutationObserver(() => (window as any).said.push(document.querySelector('#heard')!.textContent)).observe(document.querySelector('#heard')!, { childList: true }));
  }, still);
  await page.goto(url + hash);
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#film .plug')!.style.left && (document.body.classList.contains('calm') || document.querySelector<HTMLElement>('#film')!.dataset.phase));
  const press = async (sel: string) => {
    const box = (await page.locator(sel).boundingBox())!;
    const at: [number, number] = [box.x + box.width / 2, box.y + box.height / 2];
    await (touch ? page.touchscreen.tap(...at) : page.mouse.click(...at));
  };
  return { page, errors, touch, press, name: `${width}x${height}${still ? ' calm' : ''}` };
}
async function done({ page, errors, name }: Open, what: string) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${name}: scrolls sideways`);
  assert.deepEqual(errors, [], `${name}: script errors`);
  await page.context().close();
  console.log(`${engine} ${name} ${what}: fine`);
}
const shot = async ({ page, name }: Open, what: string) => void (out && (await page.screenshot({ path: `${out}/${engine}-${name.replace(' ', '-')}-${what}.png` })));
const now = (page: Page, stage: string) => page.locator(stage).evaluate((e: HTMLElement) => ({ ...e.dataset }) as Record<string, string>);
const said = (page: Page) => page.evaluate(() => (window as any).said as string[]);
/** Runs inside the page, frame by frame, so that a short moment isn't missed. */
const moment = (page: Page, stage: string, phase: string, paid = 0) =>
  page.waitForFunction(([s, p, n]) => {
    const d = document.querySelector<HTMLElement>(s)!.dataset;
    return d.phase === p && d.light === 'lit' && +d.paid! >= +n;
  }, [stage, phase, String(paid)] as const, { timeout: 25_000, polling: 'raf' });
const heard = (page: Page, n: number) => page.waitForFunction((n) => (window as any).said.length >= n, n, { timeout: 25_000 });
const still = async (page: Page, why: string) => {
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => (window as any).frames_);
  await page.waitForTimeout(500);
  assert.ok((await page.evaluate(() => (window as any).frames_)) - before <= 1, `still drawing: ${why}`);
};

/** The plug at the top, at the moment that counts and at one that doesn't; the switch; the cat. */
async function film(width: number, height: number) {
  const o = await open(width, height), { page, press } = o;
  // Hands off for the first round: it plays by itself.
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#film')!.dataset.paid === '2', null, { timeout: 15_000 });
  await shot(o, 'film');
  assert.equal(await page.locator('#limit').evaluate((e) => getComputedStyle(e).opacity), '0');
  assert.deepEqual(await said(page), [], 'nobody touched anything, so nothing is read out');
  await page.reload();
  await moment(page, '#film', 'danger');
  await press('#film .plug');
  assert.equal((await now(page, '#film')).light, 'dark', 'the light answers at once');
  await heard(page, 1);
  assert.deepEqual(await said(page), ['The cat got paid twice.']);
  assert.match(await page.locator('h1').innerText(), /can pay you twice\.$/);
  await moment(page, '#film', 'pre');
  await press('#film .plug');
  await heard(page, 2);
  assert.equal((await said(page))[1], 'The cat got paid once.');
  assert.match(await page.locator('h1').innerText(), /can pay you twice\.$/, 'the rule stays, whatever happened this time');
  await press('#check');
  assert.equal(await page.locator('#check').getAttribute('aria-checked'), 'true');
  await page.waitForFunction(() => /pays you once\.$/.test(document.querySelector('h1')!.innerText.trim()), null, { timeout: 1500 }); // as soon as the money it doesn't fit is gone
  await moment(page, '#film', 'danger');
  await press('#film .plug');
  await heard(page, 3);
  assert.equal((await said(page))[2], 'The cat got paid once.');
  await shot(o, 'checked');
  await page.reload();
  // Pulled twice in one round, it pays a third time, and the page says that this wasn't measured.
  for (const paid of [1, 2]) {
    await moment(page, '#film', 'danger', paid);
    await press('#film .plug');
    await page.waitForFunction((n) => getComputedStyle(document.querySelector('#limit')!).opacity === String(n), paid - 1);
  }
  await heard(page, 1);
  assert.equal((await said(page))[0], 'The cat got paid again and again. We only measured one crash, so two at most.');
  await done(o, 'film');
}

/** The seven: they start by themselves, a hand takes over, and every question ends as measured, on one screen. */
async function seven(width: number, height: number) {
  const o = await open(width, height), { page, press } = o;
  const words = () => page.locator('#events').textContent().then((t) => t!.trim());
  const ended = (ask: number, accident: number) =>
    page.waitForFunction(([n, t]) => document.querySelectorAll('#events p')[+n].textContent === t, [accident, answer(robots, ASKS[ask], ACCIDENTS[accident]).join('')] as const, { timeout: 15_000 });
  const counts = () => page.locator('#tools small').evaluateAll((all) => all.map((e) => (e as HTMLElement).innerText.trim()));
  await page.locator('#real').evaluate((e) => e.scrollIntoView());
  assert.equal(await words(), '', 'nothing is said before it has happened');
  await ended(0, 0);
  assert.deepEqual(await said(page), [], 'they did that by themselves, so nothing is read out');
  await shot(o, 'seven');
  const tall = () => page.locator('#real').evaluate((e) => e.clientHeight), high = await tall();
  for (const ask of [1, 2, 0]) {
    await press(`#asks button:nth-child(${ask + 1})`);
    assert.equal(await words(), '', 'the last answer is gone at once');
    assert.deepEqual(new Set(await counts()), new Set(['']), 'so are the old numbers');
    assert.ok((await page.locator('#tools .money').evaluateAll((all) => all.every((c) => new DOMMatrix(getComputedStyle(c).transform).m42 > 40 * 4 * parseFloat(getComputedStyle(c).getPropertyValue('--k'))))), 'and the old money');
    for (const accident of [0, 1]) {
      await ended(ask, accident);
      await page.waitForTimeout(400);
      const sums = robots.map((r) => {
        const its = ACCIDENTS.slice(0, accident + 1).map((a) => ending(r, ASKS[ask], a));
        return its.every(Boolean) ? its.reduce((n, e) => [n[0] + e![0], n[1] + e![2]], [0, 0]) : null;
      });
      assert.deepEqual(await counts(), sums.map((e) => (e ? (width < 640 ? `twice: ${e[0]}/${e[1]}` : `paid twice: ${e[0]} of ${e[1]}`) : '')));
      // One banknote each, and the cat on top of them (or in the middle of a small hop).
      const up = await page.locator('#tools .cat').evaluateAll((cats) =>
        cats.map((c) => {
          const css = getComputedStyle(c), thick = (224 - +css.getPropertyValue('--top')) / 40;
          return -new DOMMatrix(css.transform).m42 / parseFloat(css.getPropertyValue('--k')) / thick;
        }),
      );
      sums.forEach((e, i) => assert.ok(up[i] > (e?.[0] ?? 0) - 0.6 && up[i] < (e?.[0] ?? 0) + 6, `${robots[i].name}: ${up[i]} banknotes high instead of ${e?.[0] ?? 0}`));
    }
    assert.equal(await tall(), high, 'the page changes its height');
    // Whoever wasn't tested is closed for this question, and only for this one.
    assert.deepEqual(await page.locator('#tools b.none').evaluateAll((all) => all.filter((e) => e.checkVisibility()).map((e) => e.textContent)), ask === 1 ? ['not tested'] : []);
    const seen = await page.locator('#real').evaluate((e) => [e.querySelector('#question')!, e.querySelector('#events')!].map((q) => q.getBoundingClientRect()).every((q) => q.top >= 0 && q.bottom <= innerHeight));
    assert.ok(seen, `${width}x${height}: the question and the answer don't fit on one screen`);
    if (ask === 1) await shot(o, 'seven-visit');
  }
  assert.deepEqual(await said(page), [1, 2, 0].flatMap((ask) => ACCIDENTS.map((a) => answer(robots, ASKS[ask], a).join(''))));
  await done(o, 'seven');
}

/** Changing one's mind at any moment: the old round is over at once, and the new one ends as if nothing had been before. */
async function changes() {
  const o = await open(1280, 800), { page } = o;
  await page.locator('#real').evaluate((e) => e.scrollIntoView());
  const wrong = await page.evaluate(async () => {
    const asks = [...document.querySelectorAll<HTMLElement>('#asks button')], wrong: string[] = [];
    for (let i = 0; i < 60; i++) {
      await new Promise((go) => setTimeout(go, 40 + ((i * 397) % 900)));
      asks[(i * 2 + 1) % 3].click();
      const look = (when: string) => {
        const text = [...document.querySelectorAll('#events p, #tools small')].map((e) => e.textContent!.trim()).join('');
        const low = [...document.querySelectorAll<HTMLElement>('.money')].every((c) => new DOMMatrix(getComputedStyle(c).transform).m42 > 40 * 4 * parseFloat(getComputedStyle(c).getPropertyValue('--k')));
        const dark = document.querySelectorAll('#tools .off').length;
        if (dark && when === 'at once') wrong.push(`choice ${i}: still dark over ${dark}`);
        if (text || !low) wrong.push(`choice ${i}, ${when}: "${text}"${low ? '' : ', old money'}`);
      };
      look('at once');
      await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
      look('two frames later');
    }
    asks[1].click();
    asks[2].click();
    return wrong;
  });
  assert.deepEqual(wrong, []);
  await page.waitForFunction((t) => document.querySelectorAll('#events p')[1].textContent === t, answer(robots, 'order', 'DUP').join(''), { timeout: 15_000 });
  assert.deepEqual(new Set(await page.locator('#tools small').evaluateAll((all) => all.map((e) => (e as HTMLElement).innerText))), new Set(['paid twice: 0 of 40']));
  await done(o, 'changing the question 60 times');
}

/** What must be read can be read: no text under 13 px, and enough contrast on its own background. */
async function legible() {
  for (const [w, h] of [[320, 568], [844, 390], [1440, 900]]) {
    const o = await open(w, h);
    const small = await o.page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('main *, footer *')]
        .filter((e) => e.checkVisibility() && !e.closest('.unseen, [aria-hidden=true], #tools canvas') && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
        .map((e) => [e.textContent!.trim().slice(0, 30), parseFloat(getComputedStyle(e).fontSize)] as const)
        .filter(([, px]) => px < 13),
    );
    assert.deepEqual(small, [], `${o.name}: too small to read`);
    await done(o, 'legible');
  }
  for (const less of [true, false])
    for (const [w, h] of [[320, 568], [360, 640], [390, 844], [844, 390], [768, 1024], [1024, 600], [1440, 900]]) {
      const o = await open(w, h, less);
      await o.page.waitForTimeout(300);
      if (!less) {
        await o.page.evaluate(() => Object.keys((window as any).drawn).forEach((k) => delete (window as any).drawn[k]));
        await moment(o.page, '#film', 'danger', 2);
      }
      const small = await o.page.evaluate(() => Object.entries((window as any).drawn as Record<string, number>).filter(([, px]) => px < 12.95));
      assert.ok(await o.page.evaluate(() => 'Paid twice' in (window as any).drawn));
      assert.deepEqual(small, [], `${o.name}: words in the picture are too small to read`);
      if (less) await shot(o, 'still');
      await done(o, 'legible pictures');
    }
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const colour = (name: string) => css.match(new RegExp(`--${name}: (#\\w{6})`))![1];
  const light = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.ok(contrast('#ffffff', colour('floor')) >= 4.5 && contrast(colour('yellow'), colour('floor')) >= 3 && contrast(colour('ink'), colour('yellow')) >= 4.5 && contrast(colour('ink'), colour('wall')) >= 4.5 && contrast(colour('ink'), colour('dim')) >= 4.5 && contrast(colour('ink'), colour('white')) >= 4.5);
}

/** On a device that only manages eight frames a second the story takes no longer than on any other. */
async function slowly() {
  const o = await open(1280, 800), { page } = o;
  await page.addInitScript(() => (window.requestAnimationFrame = (f) => window.setTimeout(() => f(performance.now()), 125)));
  await page.reload();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#film')!.dataset.phase);
  const start = Date.now();
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#film')!.dataset.phase === 'done', null, { timeout: 15_000 });
  const took = (Date.now() - start) / 1000;
  assert.ok(took < 8.7, `the first round took ${took.toFixed(1)} s instead of 7`);
  await done(o, 'eight frames a second');
}

/** Scrolled halfway past, the switch still plays out: the money goes, and the headline follows. */
async function halfway() {
  const o = await open(1280, 800), { page } = o;
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#film')!.dataset.paid === '2', null, { timeout: 15_000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => scrollTo(0, innerHeight * 0.45));
  await page.waitForTimeout(200);
  await page.locator('#check').click();
  await page.waitForFunction(() => /pays you once\.$/.test(document.querySelector('h1')!.innerText.trim()), null, { timeout: 2000 });
  await done(o, 'the switch, scrolled halfway past');
}

/** Nothing moves that isn't in view, and a plug held in the hand comes back when it is let go. */
async function quiet() {
  const o = await open(1440, 900), { page } = o;
  await page.locator('#programmers summary').click();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  // Tall enough to leave every scene behind.
  await page.evaluate(() => (document.querySelector('footer')!.style.minHeight = '1400px'));
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await still(page, 'everything is out of view');
  await page.evaluate(() => scrollTo(0, 0));
  await moment(page, '#film', 'pre');
  for (const y of [900, 1800, 200, 2400, 0]) await page.evaluate((y) => scrollTo(0, y), y);
  await moment(page, '#film', 'pre');
  // A hidden tab: the browser says so, and the page stops asking for frames.
  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await hide(true);
  await still(page, 'the tab is hidden');
  await hide(false);
  await moment(page, '#film', 'pre');
  await page.locator('#film .pause').click();
  await still(page, 'paused');
  assert.equal(await page.locator('#film .pause').textContent(), 'Play');
  // A hand on the plug ends the pause. Dragged out, let go in the air, it falls and the cat puts it back.
  const box = (await page.locator('#film .plug').boundingBox())!, [x, y] = [box.x + box.width - 60, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  assert.equal((await now(page, '#film')).light, 'dark');
  await page.mouse.move(x + 160, y - 90, { steps: 8 });
  await page.waitForTimeout(1500);
  assert.equal((await now(page, '#film')).light, 'dark', 'held, it stays out');
  await page.mouse.move(x + 160, -40, { steps: 4 });
  await page.mouse.up();
  await page.mouse.move(x + 160, 60, { steps: 2 }); // let go outside the window, and back again
  await page.waitForFunction(() => document.querySelector<HTMLElement>('#film')!.dataset.light === 'lit', null, { timeout: 5000 });
  await done(o, 'out of view, hidden, paused, dragged');
}

/** By keyboard alone. */
async function keyboard() {
  const o = await open(1280, 800), { page } = o;
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement!.className), 'plug');
  await moment(page, '#film', 'danger');
  await page.keyboard.press('Enter');
  assert.equal((await now(page, '#film')).light, 'dark');
  await page.keyboard.press('Space');
  assert.equal((await now(page, '#film')).light, 'lit');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  assert.equal(await page.locator('#check').getAttribute('aria-checked'), 'true');
  await page.locator('#asks [aria-checked=true]').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(() => document.activeElement!.textContent), '“Did I already pay for this toy?”');
  await page.waitForFunction((t) => document.querySelectorAll('#events p')[1].textContent === t, answer(robots, 'order', 'DUP').join(''), { timeout: 15_000 });
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement!.textContent), 'Pause');
  await page.keyboard.press('Enter');
  await still(page, 'paused by keyboard');
  await done(o, 'by keyboard');
}

/** A thumb scrolls the page, except on the plug. */
async function thumb() {
  if (engine !== 'chromium') return;
  const o = await open(390, 844), { page } = o;
  const cdp = await page.context().newCDPSession(page);
  const swipe = async (x: number, y: number, by: number) => {
    const at = (y: number) => [{ x, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(y) });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y + (by * i) / 10) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(250);
    return page.evaluate(() => scrollY);
  };
  const box = (await page.locator('#film .plug').boundingBox())!;
  assert.equal(await swipe(box.x + box.width / 2, box.y + box.height - 30, -90), 0, 'the plug scrolls');
  assert.ok((await swipe(200, 300, -160)) > 60, 'the rest doesn’t scroll');
  await done(o, 'thumb');
}

/** Less motion: nothing moves, the story is told in pictures, and the seven still answer. */
async function calm(width: number, height: number) {
  const o = await open(width, height, true), { page } = o;
  await still(page, 'less motion was asked for');
  await shot(o, 'film');
  const says = () => page.locator('#events p').allTextContents(), both = (ask: number) => ACCIDENTS.map((a) => answer(robots, ASKS[ask], a).join(''));
  assert.deepEqual(await says(), both(0));
  await page.locator('#asks button').nth(1).click();
  assert.deepEqual(await says(), both(1));
  await still(page, 'less motion was asked for');
  await shot(o, 'seven');
  await page.locator('#film .pause').click();
  await moment(page, '#film', 'danger');
  await done(o, 'less motion');
}

/** The part for programmers: closed at first, opened by keyboard or by its own link. */
async function programmers() {
  const o = await open(1280, 800), { page } = o;
  const code = page.locator('#programmers code');
  assert.equal(await code.isVisible(), false);
  await page.locator('#programmers summary').press('Enter');
  assert.equal(await code.isVisible(), true);
  assert.ok((await page.locator('#counts').textContent())!.includes(' runs with no key'));
  await done(o, 'for programmers');
  const own = await open(390, 844, false, '#programmers');
  await own.page.locator('#programmers code').waitFor();
  const { top } = await own.page.locator('#programmers').evaluate((e) => e.getBoundingClientRect().toJSON());
  assert.ok(top > -2 && top < 844, `its own link doesn't lead there (${top})`);
  await done(own, 'its own link');
}

async function sizes() {
  for (const [w, h] of [[320, 568], [360, 640], [844, 390], [768, 1024], [1024, 768], [1024, 600], [1920, 1080]]) {
    const o = await open(w, h), { page } = o;
    // Everything to press is on the screen and big enough for a finger.
    for (const b of await page.locator('button:visible, summary').all()) {
      const r = (await b.boundingBox())!, name = (await b.textContent())!.trim();
      assert.ok(r.x > -2 && r.x + r.width < w + 2, `${o.name}: "${name}" is cut off`);
      assert.ok(r.height >= 24 && r.width >= 24, `${o.name}: "${name}" is too small (${Math.round(r.width)}x${Math.round(r.height)})`);
    }
    await page.setViewportSize({ width: h, height: w });
    await page.waitForTimeout(150);
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    if (out) await page.screenshot({ path: `${out}/${engine}-${w}x${h}-all.png`, fullPage: true });
    await done(o, 'layout');
  }
}

// Three at a time: more would only measure how busy the machine is.
const work = [() => film(390, 844), () => film(1440, 900), () => seven(1440, 900), () => seven(390, 844), () => seven(360, 640), () => seven(1280, 600), () => seven(1280, 800), quiet, sizes, changes, halfway, slowly, keyboard, legible, () => calm(390, 664), () => calm(1280, 720), thumb, programmers];
await Promise.all([0, 1, 2].map(async () => {
  for (let next; (next = work.shift()); ) await next();
}));
await browser.close();
await server.close();
process.exit(0);
