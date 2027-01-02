// Source vs render: every image the redesigned pages request is a public variant, its bytes match the
// published file (the file name is the hash of its bytes), and how large it is drawn compared with
// its own pixels. Run against a running gallery:  node qa/visual-redesign/image-audit.mjs [baseUrl]
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://localhost:3140';
const OUT = process.env.QA_OUT ?? path.dirname(fileURLToPath(import.meta.url));
const PAGES = ['/', '/?device=desktop', '/flavors', '/flavors?device=desktop', '/flavors/fund-list', '/flavors/article-page?device=desktop', '/products/dime.co.th', '/screens/scbam.com__fund__mobile__t1', '/screens/finnomena.com__home__desktop__t0?in=home&device=desktop'];
const watchdog = setTimeout(() => { console.error('gave up after 180s'); process.exit(2); }, 180_000);

const browser = await chromium.launch();
const report = { requests: { total: 0, outsidePublic: [], hashMismatch: [] }, render: [] };
const checked = new Set();
for (const [name, viewport] of [['390', { width: 390, height: 844 }], ['1440', { width: 1440, height: 900 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: name === '390' ? 3 : 2 });
  page.on('response', async (response) => {
    const url = new URL(response.url());
    if (!url.pathname.startsWith('/img/')) return;
    report.requests.total++;
    if (!url.pathname.startsWith('/img/public/')) report.requests.outsidePublic.push(url.pathname);
    if (checked.has(url.pathname) || response.status() !== 200) return;
    checked.add(url.pathname);
    const body = await response.body().catch(() => null);
    const expected = path.basename(url.pathname, path.extname(url.pathname));
    if (body && crypto.createHash('sha256').update(body).digest('hex') !== expected) report.requests.hashMismatch.push(url.pathname);
  });
  for (const route of PAGES) {
    await page.goto(BASE + route, { waitUntil: 'networkidle', timeout: 15000 });
    for (const image of await page.locator('img').all()) {
      await image.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
      await image.evaluate((element) => element.decode().catch(() => {})).catch(() => {});
    }
    const sizes = await page.evaluate(() => [...document.images].map((image) => ({
      where: image.closest('.stage') ? 'stage' : image.closest('.section-strip') ? 'sections' : image.closest('.flavor-card') ? 'type card' : 'screen card',
      natural: `${image.naturalWidth}×${image.naturalHeight}`,
      drawnWidth: image.clientWidth,
      // Image pixels per device pixel: above 1 means the file has more detail than the screen shows.
      density: +(image.naturalWidth / (image.clientWidth * devicePixelRatio)).toFixed(2),
      loaded: image.complete && image.naturalWidth > 0,
    })));
    const byKind = {};
    for (const size of sizes) {
      byKind[size.where] ??= [];
      byKind[size.where].push(size);
    }
    for (const [where, list] of Object.entries(byKind)) {
      const densities = list.map((size) => size.density).sort((a, b) => a - b);
      report.render.push({
        viewport: name, route, where, count: list.length, loaded: list.filter((size) => size.loaded).length,
        drawnWidth: [...new Set(list.map((size) => size.drawnWidth))].slice(0, 4).join('/'),
        density: `${densities[0]}–${densities.at(-1)}`,
      });
    }
  }
  await page.close();
}
await browser.close();
clearTimeout(watchdog);
fs.writeFileSync(path.join(OUT, 'image-audit.json'), JSON.stringify(report, null, 2));
console.log(`image requests: ${report.requests.total}, outside /img/public/: ${report.requests.outsidePublic.length}, hash mismatches: ${report.requests.hashMismatch.length}`);
for (const row of report.render) console.log(`${row.viewport} ${row.route} ${row.where}: ${row.loaded}/${row.count} loaded, drawn ${row.drawnWidth}px, file px per device px ${row.density}`);
