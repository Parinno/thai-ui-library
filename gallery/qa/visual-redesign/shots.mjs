// Bounded screenshots for the visual redesign: each page at the given widths, images scrolled into
// view and decoded first. Each page gets a full-page shot and a first-screen shot at the real viewport.
// The page scrolls only vertically, so the home rails stay as a fresh visit sees them (first card
// aligned, the next one peeking); phone widths add a separate shot of a rail swiped by one card.
// Usage: node qa/visual-redesign/shots.mjs <outDir> <width,...> [path,...]
import { chromium } from 'playwright';
import fs from 'node:fs';

const [outDir, widthList, pathList] = process.argv.slice(2);
const base = process.env.GALLERY_URL ?? 'http://localhost:3140';
const widths = widthList.split(',').map(Number);
const paths = (pathList ?? '/,/flavors,/flavors/fund-list,/screens/scbam.com__fund__mobile__t2,/screens/finnomena.com__home__desktop__t0?in=home').split(',');
fs.mkdirSync(outDir, { recursive: true });
const watchdog = setTimeout(() => { console.error('watchdog: gave up'); process.exit(2); }, 240_000);

async function settle(page) {
  const count = await page.locator('img').count();
  for (let i = 0; i < count; i++) {
    // Bring the image's row into view without scrolling any rail sideways.
    await page.locator('img').nth(i).evaluate((el) => {
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - innerHeight / 2);
      // An image further along a rail is not loaded until the rail is swiped: give up after 3 s.
      return Promise.race([el.decode().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
    }).catch(() => {});
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
}

const browser = await chromium.launch();
for (const width of widths) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: width < 600 ? 2 : 1, locale: 'en-US' });
  const page = await context.newPage();
  for (const path of paths) {
    const name = `${width}-${path.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home'}`;
    try {
      await page.goto(base + path, { waitUntil: 'networkidle', timeout: 15000 });
      await settle(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const rails = await page.evaluate(() => [...document.querySelectorAll('.is-rail')].map((rail) => rail.scrollLeft));
      await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true, timeout: 15000 });
      await page.screenshot({ path: `${outDir}/${name}-viewport.png`, timeout: 15000 });
      console.log(name, overflow > 0 ? `OVERFLOW ${overflow}px` : 'ok', rails.length ? `rails at ${rails.join(',')}` : '');
      if (rails.length && width < 600) {
        const rail = page.locator('.is-rail').first();
        await rail.evaluate((el) => { el.scrollIntoView({ block: 'center' }); el.scrollBy({ left: el.firstElementChild.getBoundingClientRect().width }); });
        await page.waitForTimeout(500);
        await rail.evaluate((el) => Promise.race([
          Promise.all([...el.querySelectorAll('img')].filter((img) => img.getBoundingClientRect().left < innerWidth).map((img) => img.decode().catch(() => {}))),
          new Promise((done) => setTimeout(done, 3000)),
        ]));
        await page.screenshot({ path: `${outDir}/${name}-rail-swiped.png`, timeout: 15000 });
      }
    } catch (error) {
      console.log(name, 'FAILED', error.message.split('\n')[0]);
    }
  }
  await context.close();
}
await browser.close();
clearTimeout(watchdog);
