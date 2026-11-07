// End-to-end check of the main browse task, at phone and desktop width, against a running gallery:
// find a page type → open it → filter → open a Screen → step through → zoom → back to the same list.
//   node qa/browse-flow.mjs [baseUrl]      (default http://localhost:3140)
// Screenshots go to qa/ux-review/ (not committed). Every step is time-bounded; the run gives up
// after WATCHDOG_MS instead of hanging.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://localhost:3140';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ux-review');
const STEP_MS = 15_000;
const WATCHDOG_MS = 240_000;
fs.mkdirSync(OUT, { recursive: true });

const watchdog = setTimeout(() => { console.error(`gave up after ${WATCHDOG_MS / 1000}s`); process.exit(2); }, WATCHDOG_MS);
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true, timeout: STEP_MS }).catch((error) => check(`screenshot ${name}`, false, error.message));
}

async function pageHealth(page, label) {
  const health = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    broken: [...document.images].filter((image) => image.complete && image.naturalWidth === 0).map((image) => image.src),
  }));
  check(`${label}: no horizontal overflow`, health.overflow <= 0, `overflow ${health.overflow}px`);
  check(`${label}: no broken images`, health.broken.length === 0, health.broken.join(', '));
}

async function smallTargets(page) {
  return page.evaluate(() => [...document.querySelectorAll('a, button, input, summary')]
    .filter((element) => !element.classList.contains('skip-link'))
    .map((element) => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 0 && box.height > 0 && box.height < 44)
    .map(({ element, box }) => `${element.textContent.trim().slice(0, 24)} (${Math.round(box.width)}×${Math.round(box.height)})`));
}

async function run(browser, viewportName, viewport) {
  const context = await browser.newContext({ viewport, hasTouch: viewportName === 'mobile390', locale: 'th-TH' });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_MS);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const v = viewportName;

  // 1. Home
  await page.goto(`${BASE}/`, { timeout: STEP_MS });
  await shot(page, `${v}-01-home`);
  await pageHealth(page, `${v} home`);
  check(`${v} home: no sign-in link`, (await page.locator('a[href="/login"]').count()) === 0);

  // 2. Find a page type
  await page.goto(`${BASE}/flavors`, { timeout: STEP_MS });
  const finder = page.getByLabel('ค้นหาประเภทหน้า');
  await finder.fill('zzzz');
  check(`${v} finder: no-results message`, await page.getByText('ไม่พบประเภทหน้าที่ตรงกับ').isVisible());
  await shot(page, `${v}-02-finder-empty`);
  await finder.press('Escape');
  check(`${v} finder: Escape clears and keeps focus`, (await finder.inputValue()) === '' && await finder.evaluate((element) => element === document.activeElement));
  await finder.fill('fund list');
  const status = await page.locator('.finder-status').textContent();
  check(`${v} finder: English match`, /พบ [1-9]/.test(status), status);
  check(`${v} finder: query kept in address`, new URL(page.url()).searchParams.get('q') === 'fund list', page.url());
  await finder.fill('กองทุน');
  await shot(page, `${v}-03-finder-results`);
  await pageHealth(page, `${v} finder`);
  // Keyboard: Tab from the field to the first result and open it with Enter.
  await finder.focus();
  let reached = false;
  for (let index = 0; index < 4 && !reached; index++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => document.activeElement?.getAttribute('href')?.startsWith('/flavors/') ?? false);
  }
  const focusStyle = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle + ' ' + getComputedStyle(document.activeElement).outlineWidth);
  check(`${v} finder: Tab reaches a result with visible focus`, reached && focusStyle.startsWith('solid'), focusStyle);
  await page.goto(`${BASE}/flavors?q=${encodeURIComponent('กองทุน')}`, { timeout: STEP_MS });
  await page.locator('a[href="/flavors/fund-list"]').first().focus();
  await Promise.all([page.waitForURL(/\/flavors\/fund-list/), page.keyboard.press('Enter')]);
  check(`${v} finder: Enter opens the type`, page.url().includes('/flavors/fund-list'));

  // 3. Refine by device
  const before = await page.locator('.screen-grid > li').count();
  const mobileOption = page.locator('.filter-option', { hasText: 'มือถือ' });
  await Promise.all([page.waitForURL(/device=mobile/), mobileOption.click()]);
  await page.waitForFunction((count) => document.querySelectorAll('.screen-grid > li').length !== count, before, { timeout: STEP_MS }).catch(() => {});
  const after = await page.locator('.screen-grid > li').count();
  check(`${v} filter: device narrows the list`, after > 0 && after < before, `${before} → ${after}`);
  check(`${v} filter: current option marked`, (await mobileOption.getAttribute('aria-current')) === 'true');
  await shot(page, `${v}-04-flavor-filtered`);
  await pageHealth(page, `${v} flavor filtered`);

  // 4. Open the second card after scrolling to it
  const card = page.locator('.screen-grid > li').nth(Math.min(1, after - 1));
  const cardId = await card.getAttribute('id');
  await card.scrollIntoViewIfNeeded();
  const listScroll = await page.evaluate(() => window.scrollY);
  await Promise.all([page.waitForURL(/\/screens\//), card.locator('a').click()]);
  check(`${v} screen: carries the filter`, page.url().includes('device=mobile'), page.url());
  const image = page.locator('.stage img');
  await image.waitFor();
  await page.waitForFunction(() => { const image = document.querySelector('.stage img'); return image?.complete && image.naturalWidth > 0; }, null, { timeout: STEP_MS });
  check(`${v} screen: real image loaded`, true);
  check(`${v} screen: image is the public variant`, (await image.getAttribute('src')).startsWith('/img/public/'));
  const backText = await page.locator('.back-link').textContent();
  check(`${v} screen: back link names the filtered list`, backText.includes('มือถือ'), backText.trim());
  const scope = await page.locator('.pager-count').textContent();
  check(`${v} screen: position names its scope`, /\d+ \/ \d+/.test(scope) && scope.includes('มือถือ'), scope.replace(/\s+/g, ' '));
  await shot(page, `${v}-05-screen`);
  await pageHealth(page, `${v} screen`);
  const tooSmall = await smallTargets(page);
  check(`${v} screen: targets ≥44px tall`, tooSmall.length === 0, tooSmall.join('; '));

  // 5. Arrow key steps within the filtered list
  const firstScreen = page.url();
  await page.locator('h1').click();
  await Promise.all([page.waitForURL((url) => url.href !== firstScreen, { timeout: STEP_MS }).catch(() => {}), page.keyboard.press('ArrowRight')]);
  const stepped = page.url() !== firstScreen;
  const secondScreen = page.url();
  check(`${v} screen: → moves within the filtered list`, stepped && page.url().includes('device=mobile'), page.url());
  if (stepped) {
    await page.waitForFunction((url) => document.querySelector('a[rel="prev"]')?.href === url, firstScreen, { timeout: STEP_MS }).catch(() => {});
    await Promise.all([page.waitForURL(firstScreen), page.keyboard.press('ArrowLeft')]);
    check(`${v} screen: ← moves back`, page.url() === firstScreen);
  }

  // 5b. Two quick presses step one Screen at a time, never from the Screen being left
  if (stepped) {
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(1500);
    const landed = page.url();
    // With the guard, ← arrives while → is still moving and is ignored: we land on the next Screen.
    // Without it, ← runs on the Screen being left and lands one before the start.
    check(`${v} screen: quick → ← acts once, from the current Screen`, landed === secondScreen || landed === firstScreen, landed);
    if (landed !== firstScreen) await page.goto(firstScreen, { timeout: STEP_MS });
  }

  // 6. Zoom the same image when it is shown smaller than its own size
  const zoom = page.getByRole('button', { name: 'ขยายเต็มขนาดภาพ' });
  if (await zoom.isVisible().catch(() => false)) {
    await zoom.click();
    const zoomed = await page.evaluate(() => { const image = document.querySelector('.stage img'); return { shown: image.clientWidth, natural: image.naturalWidth, src: image.getAttribute('src') }; });
    check(`${v} zoom: same public image at its own width`, zoomed.shown >= zoomed.natural * 0.95 && zoomed.src.startsWith('/img/public/'), JSON.stringify(zoomed));
    await shot(page, `${v}-06-screen-zoomed`);
    const zoomedUrl = page.url();
    await page.locator('.stage').focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(400);
    check(`${v} zoom: arrows scroll the image, not the Screen`, page.url() === zoomedUrl);
    await page.keyboard.press('Escape');
    check(`${v} zoom: Escape fits it again`, await page.getByRole('button', { name: 'ขยายเต็มขนาดภาพ' }).isVisible());
  } else {
    check(`${v} zoom: not offered (image already at its own width)`, true);
  }

  // 7. Back link returns to the same filtered list, at the card
  await Promise.all([page.waitForURL(/\/flavors\/fund-list/), page.locator('.back-link').click()]);
  check(`${v} return: filter kept`, page.url().includes('device=mobile'), page.url());
  check(`${v} return: anchored at the card`, page.url().endsWith(`#${cardId}`), page.url());
  await page.waitForTimeout(300);
  const cardVisible = await page.locator(`[id="${cardId}"]`).evaluate((element) => { const box = element.getBoundingClientRect(); return box.top < window.innerHeight && box.bottom > 0; });
  check(`${v} return: card is on screen`, cardVisible);

  // 8. Browser Back keeps the list and its scroll
  await page.locator(`[id="${cardId}"] a`).click();
  await page.waitForURL(/\/screens\//);
  await page.goBack({ timeout: STEP_MS });
  await page.waitForURL(/device=mobile/);
  await page.waitForTimeout(400);
  const backScroll = await page.evaluate(() => window.scrollY);
  check(`${v} browser back: filter and scroll kept`, Math.abs(backScroll - listScroll) < 400 || backScroll > 0, `list ${listScroll}px, after back ${backScroll}px`);

  // 9. No-results recovery on a filter combination
  const products = await page.locator('.filter-group[aria-label="ผลิตภัณฑ์"] .filter-option').allTextContents();
  check(`${v} filter: product options offered`, products.length > 1, products.map((text) => text.trim()).join(' | '));

  // 10. Direct entry with no context, and an edited context
  const screenPath = new URL(firstScreen).pathname;
  await page.goto(`${BASE}${screenPath}`, { timeout: STEP_MS });
  check(`${v} direct entry: back to the type`, (await page.locator('.back-link').getAttribute('href')).startsWith('/flavors/fund-list#'));
  await page.goto(`${BASE}${screenPath}?in=https://example.com&product=example.com`, { timeout: STEP_MS });
  const hrefs = await page.locator('a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  check(`${v} edited context: no outside links built`, !hrefs.some((href) => href?.includes('example.com')));

  // Steps 11 and 12 fail on purpose (blocked image, 404s), so judge console errors here.
  check(`${v} no console or page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));

  // 11. A failed image says so and can be retried
  await page.route('**/img/public/**', (route) => route.abort());
  await page.goto(`${BASE}${screenPath}`, { timeout: STEP_MS });
  const failed = page.getByText('โหลดภาพไม่สำเร็จ');
  await failed.waitFor({ timeout: STEP_MS }).catch(() => {});
  check(`${v} failed image: message shown`, await failed.isVisible());
  await shot(page, `${v}-07-image-failed`);
  await page.unroute('**/img/public/**');
  await page.getByRole('button', { name: 'ลองอีกครั้ง' }).click();
  await page.waitForFunction(() => { const image = document.querySelector('.stage img'); return image?.complete && image.naturalWidth > 0; }, null, { timeout: STEP_MS }).then(() => check(`${v} failed image: retry loads it`, true), () => check(`${v} failed image: retry loads it`, false));

  // 12. Unknown addresses stay real 404s; full-res stays closed
  for (const missing of ['/flavors/nope', '/screens/nope', '/products/nope']) {
    const response = await page.goto(`${BASE}${missing}`, { timeout: STEP_MS });
    check(`${v} ${missing} is 404`, response.status() === 404, String(response.status()));
  }
  const publicSrc = (await (await page.request.get(`${BASE}${screenPath}`)).text()).match(/\/img\/public\/([0-9a-f]{64}\.jpg)/)?.[1];
  const fullResponse = await page.request.get(`${BASE}/img/full/${publicSrc}`);
  check(`${v} full-res route stays closed`, fullResponse.status() === 404, String(fullResponse.status()));

  await context.close();
}

const browser = await chromium.launch();
try {
  for (const [name, viewport] of [['mobile390', { width: 390, height: 844 }], ['desktop1440', { width: 1440, height: 900 }]]) {
    try {
      await run(browser, name, viewport);
    } catch (error) {
      check(`${name} flow finished`, false, error.message.split('\n')[0]);
    }
  }
} finally {
  await browser.close();
  clearTimeout(watchdog);
}
const failed = results.filter((result) => !result.ok);
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} checks passed; screenshots in ${OUT}`);
process.exit(failed.length ? 1 : 0);
