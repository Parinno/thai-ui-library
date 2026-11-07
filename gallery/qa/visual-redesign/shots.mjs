// Bounded screenshots for the visual redesign: each page at the given widths, images scrolled into
// view and decoded first. Usage: node qa/visual-redesign/shots.mjs <outDir> <width,...> [path,...]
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
    const img = page.locator('img').nth(i);
    await img.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
    await img.evaluate((el) => el.decode().catch(() => {})).catch(() => {});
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
      await page.screenshot({ path: `${outDir}/${name}.png`, fullPage: true, timeout: 15000 });
      console.log(name, overflow > 0 ? `OVERFLOW ${overflow}px` : 'ok');
    } catch (error) {
      console.log(name, 'FAILED', error.message.split('\n')[0]);
    }
  }
  await context.close();
}
await browser.close();
clearTimeout(watchdog);
