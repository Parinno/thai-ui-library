// Viewport screenshots of the discovery path in both modes at 320/390/768/1440: the first screen of
// each page as a visitor sees it, then the page scrolled one and two screens down (images decoded
// first). Not full-page images, which get downsampled when viewed.
//   node qa/device-modes-impeccable/discovery-shots.mjs [baseUrl]   → discovery-final/{mobile,desktop}/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://localhost:3140';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'discovery-final');
const STEP_MS = 15_000;
const WIDTHS = [320, 390, 768, 1440];
const ROUTES = [
  ['home', '/'],
  ['index', '/flavors'],
  ['task-funds', '/flavors#funds-and-markets'],
  ['type-article-page', '/flavors/article-page'],
  ['product-finnomena', '/products/finnomena.com'],
];
const watchdog = setTimeout(() => { console.error('gave up after 600s'); process.exit(2); }, 600_000);
const log = [];
// Decode the images now in view, giving up on any that take longer than 5s. A lazy image below the
// fold has not started loading, and decoding it would wait for ever.
const decodeInView = () => Promise.all([...document.images]
  .filter((image) => { const box = image.getBoundingClientRect(); return box.bottom > 0 && box.top < innerHeight; })
  .map((image) => Promise.race([image.decode().catch(() => {}), new Promise((done) => setTimeout(done, 5000))])));

const browser = await chromium.launch();
for (const device of ['mobile', 'desktop']) {
  fs.mkdirSync(path.join(OUT, device), { recursive: true });
  for (const width of WIDTHS) {
    const height = width < 768 ? 844 : 900;
    const page = await browser.newPage({ viewport: { width, height } });
    for (const [name, route] of ROUTES) {
      const [pathPart, hash] = route.split('#');
      const url = `${BASE}${pathPart}${device === 'desktop' ? '?device=desktop' : ''}${hash ? `#${hash}` : ''}`;
      try {
        await page.goto(url, { timeout: STEP_MS, waitUntil: 'load' });
        await page.evaluate(decodeInView);
        const firstImage = await page.evaluate(() => { const image = document.querySelector('main img'); return image ? Math.round(image.getBoundingClientRect().top + scrollY) : null; });
        const total = await page.evaluate(() => document.documentElement.scrollHeight);
        const base = `${width}-${name}`;
        await page.screenshot({ path: path.join(OUT, device, `${base}.png`), timeout: STEP_MS });
        const startY = await page.evaluate(() => scrollY);
        for (const step of [1, 2]) {
          const y = startY + step * (height - 80);
          if (y >= total - 40) break;
          await page.evaluate((top) => window.scrollTo(0, top), y);
          await page.waitForTimeout(300);
          await page.evaluate(decodeInView);
          await page.screenshot({ path: path.join(OUT, device, `${base}-below-${step}.png`), timeout: STEP_MS });
        }
        log.push({ device, width, route, url, firstImageTop: firstImage, pageHeight: total });
      } catch (error) {
        log.push({ device, width, route, url, error: error.message });
      }
    }
    await page.close();
  }
}
await browser.close();
clearTimeout(watchdog);
fs.writeFileSync(path.join(OUT, 'shots.json'), `${JSON.stringify(log, null, 2)}\n`);
console.log(`${log.filter((row) => !row.error).length}/${log.length} pages captured`);
for (const row of log) console.log(row.device, row.width, row.route, row.error ?? `first image y=${row.firstImageTop}, page ${row.pageHeight}px`);
