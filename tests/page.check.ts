// Opens the built page at phone and desktop width in the Chrome that is already installed, and fails on
// a script error, sideways scrolling or a missing section. Screenshots go to the folder named, if any.
//   npm run build && node tests/page.check.ts [folder]
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const out = process.argv[2];
const server = await preview({ preview: { port: 7070 } });
const browser = await chromium.launch({ channel: process.env.CHROME_PATH ? undefined : 'chrome', executablePath: process.env.CHROME_PATH });
for (const [width, height] of [[390, 844], [1280, 800]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('http://localhost:7070/', { waitUntil: 'networkidle' });
  if (out) await page.screenshot({ path: `${out}/${width}-top.png` });
  await page.getByText('Refunded twice: ').waitFor({ timeout: 30_000 }); // the first replay played to its end
  for (const id of ['guards', 'run', 'fixed', 'scoreboard']) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    if (out) await page.locator(`#${id}`).screenshot({ path: `${out}/${width}-${id}.png` });
  }
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.equal(wide, 0, `${width}: the page scrolls sideways by ${wide} px`);
  assert.deepEqual(errors, [], `${width}: script errors`);
  console.log(`${width}: no errors, no sideways scrolling`);
}
await browser.close();
await server.close();
process.exit(0);
