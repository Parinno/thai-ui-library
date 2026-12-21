// End-to-end check of the main browse task, against a running gallery, in a phone and a desktop window:
// Website's Products → a category → find a pattern → its list → one Product → open a Section → step through →
// zoom → back to the same list → the Section's Product → Mobile → a Mobile Section → back to the Product.
//   node qa/browse-flow.mjs [baseUrl]      (default http://localhost:3140)
// What the pages promise is in design.md; a check that rests on something else names it.
// It works with any published library. What to open, and which controls must then be there, comes from the counts
// on the Patterns page, so a control that goes missing fails. A step the library has nothing for is
// printed as SKIP: the example library in tests/fixtures, for one, has no list to step through.
// Screenshots go to qa/ux-review/ (not committed). Every step is time-bounded; the run gives up
// after WATCHDOG_MS instead of hanging.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://localhost:3140';
const OUT = process.env.QA_OUT ?? path.join(path.dirname(fileURLToPath(import.meta.url)), 'ux-review');
const STEP_MS = 15_000;
const WATCHDOG_MS = 240_000;
fs.mkdirSync(OUT, { recursive: true });

const watchdog = setTimeout(() => { console.error(`gave up after ${WATCHDOG_MS / 1000}s`); process.exit(2); }, WATCHDOG_MS);
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
function skip(name, reason) {
  results.push({ name, ok: null, detail: reason });
  console.log(`SKIP ${name} — ${reason}`);
}

async function shot(page, name) {
  // Chromium cannot draw the full library's longest lists in one picture.
  const fullPage = await page.evaluate(() => document.documentElement.scrollHeight <= 8000);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, timeout: STEP_MS }).catch((error) => check(`screenshot ${name}`, false, error.message));
}

// A full-page screenshot does not scroll, so lazy images below the fold would still be loading in it.
// Scroll the first images into view, wait until each has decoded, then go back to the top.
const IMAGES_TO_SETTLE = 24;
async function settleImages(page, label) {
  const images = page.locator('.screen-image');
  const count = Math.min(await images.count(), IMAGES_TO_SETTLE);
  for (let index = 0; index < count; index++) await images.nth(index).scrollIntoViewIfNeeded({ timeout: STEP_MS });
  const loaded = await images.evaluateAll((frames, limit) => Promise.all(frames.slice(0, limit).map((frame) => {
    const image = frame.querySelector('img');
    return image ? image.decode().then(() => image.naturalWidth > 0, () => false) : false;
  })), count);
  check(`${label}: images decode once scrolled to`, count > 0 && loaded.every(Boolean), `${loaded.filter(Boolean).length}/${count}`);
  await page.evaluate(() => window.scrollTo(0, 0));
}

// Gallery-owned words are English. Page titles, and the names of sites and pages, may be the site's own words,
// so wherever the page repeats one (its title, a label) that name is taken out before looking for Thai.
const LIBRARY_NAMES = '.source-text, .item-tree-label, .product-head h1, .product-card-title, .screen-card .card-title, .screen-head-source a';
async function englishOnly(page, label) {
  const thai = await page.evaluate((libraryNames) => {
    const THAI = /[\u0E00-\u0E7F]/;
    const names = [...document.querySelectorAll(libraryNames)].map((element) => element.textContent.trim()).filter((name) => THAI.test(name)).sort((a, b) => b.length - a.length);
    const isThai = (text) => THAI.test(text) && THAI.test(names.reduce((rest, name) => rest.replaceAll(name, ''), text));
    const found = [];
    if (document.documentElement.lang !== 'en') found.push(`html lang=${document.documentElement.lang}`);
    if (isThai(document.title)) found.push(`title: ${document.title}`);
    const meta = document.querySelector('meta[name="description"]')?.content ?? '';
    if (isThai(meta)) found.push(`description: ${meta}`);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (isThai(node.textContent) && !node.parentElement.closest(`${libraryNames}, script, style, template, noscript`)) found.push(node.textContent.trim().slice(0, 40));
    }
    for (const element of document.querySelectorAll('[aria-label], [placeholder], [alt], [title]')) {
      for (const name of ['aria-label', 'placeholder', 'alt', 'title']) {
        const value = element.getAttribute(name);
        if (value && isThai(value)) found.push(`${name}: ${value.slice(0, 40)}`);
      }
    }
    return found;
  }, LIBRARY_NAMES);
  check(`${label}: gallery text is English`, thai.length === 0, thai.slice(0, 4).join(' | '));
}

async function pageHealth(page, label) {
  await englishOnly(page, label);
  const health = await page.evaluate(() => {
    // The page clips what is wider than the window, so it never scrolls sideways and the cut-off part is just gone.
    // Lift the clipping while measuring, or this finds nothing.
    const { documentElement: root, body } = document;
    root.style.overflowX = body.style.overflowX = 'visible';
    const overflow = root.scrollWidth - root.clientWidth;
    const widest = overflow > 0 ? [...body.querySelectorAll('*')].sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0] : null;
    root.style.overflowX = body.style.overflowX = '';
    return {
      overflow,
      widest: widest ? `, widest <${widest.localName} class="${widest.getAttribute('class') ?? ''}">` : '',
      broken: [...document.images].filter((image) => image.complete && image.naturalWidth === 0).map((image) => image.src),
    };
  });
  check(`${label}: nothing is cut off sideways`, health.overflow <= 0, `overflow ${health.overflow}px${health.widest}`);
  check(`${label}: no broken images`, health.broken.length === 0, health.broken.join(', '));
}

async function smallTargets(page) {
  return page.evaluate(() => [...document.querySelectorAll('main a, main button, main input, main summary')]
    .map((element) => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 0 && box.height > 0 && box.height < 44)
    .map(({ element, box }) => `${element.textContent.trim().slice(0, 24)} (${Math.round(box.width)}×${Math.round(box.height)})`));
}

const hrefsOf = (links) => links.evaluateAll((elements) => elements.map((element) => element.getAttribute('href')));
const textsOf = async (elements) => (await elements.allTextContents()).map((text) => text.replace(/\s+/g, ' ').trim());
const textOf = async (element) => (await element.textContent()).replace(/\s+/g, ' ').trim();
// "1,204 Sections" → 1204
const leadingCount = (text) => Number(text.match(/^[\d,]+/)?.[0].replaceAll(',', ''));
const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

// Desktop is the default and needs nothing in the address; Mobile says so.
const isAtSize = (href, size) => (size === 'mobile' ? /[?&]device=mobile/.test(href) : !/[?&]device=/.test(href));
const isSectionAt = (href, size) => href.startsWith('/screens/') && href.includes(`__${size}__`) && isAtSize(href, size);
const addressOf = (page) => page.url().slice(new URL(page.url()).origin.length);

const imageIsShown = (page) => page.waitForFunction(() => { const image = document.querySelector('.stage img'); return image?.complete && image.naturalWidth > 0; }, null, { timeout: STEP_MS }).then(() => true, () => false);
const isOnScreen = (element) => element.evaluate((node) => { const box = node.getBoundingClientRect(); return box.top < window.innerHeight && box.bottom > 0; });
const focusRing = (page) => page.evaluate(() => { const style = getComputedStyle(document.activeElement); return `${style.outlineStyle} ${style.outlineWidth}`; });
const isRing = (ring) => ring.startsWith('solid') && !ring.endsWith(' 0px');

async function run(browser, v, viewport) {
  const context = await browser.newContext({ viewport, hasTouch: v === 'mobile390', locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_MS);
  page.setDefaultNavigationTimeout(STEP_MS);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const isPhone = v === 'mobile390';
  const cards = page.locator('.screen-card');
  const sizeSwitch = page.getByRole('radiogroup', { name: 'Screen size' });

  // 1. The gallery opens on Website's Products
  await page.goto(`${BASE}/`);
  const current = page.locator('nav[aria-label="Product kinds"] a[aria-current="page"], nav[aria-label="Website sections"] a[aria-current="page"]');
  check(`${v} home: opens on Website, Products`, new URL(page.url()).pathname === '/website' && (await textsOf(current)).join() === 'Website,Products', addressOf(page));
  const products = page.locator('.product-card');
  const productHrefs = await hrefsOf(products);
  check(`${v} home: the heading counts the Products listed`, productHrefs.length > 0 && leadingCount(await textOf(page.locator('.page-head .data'))) === productHrefs.length, `${productHrefs.length} cards`);
  check(`${v} home: every Product opens at Desktop, the default`, productHrefs.every((href) => href.startsWith('/website/') && isAtSize(href, 'desktop')));
  check(`${v} home: no size switch on a list`, await sizeSwitch.count() === 0);
  check(`${v} home: no sign-in link (ADR 0006)`, await page.locator('a[href="/login"]').count() === 0);
  await settleImages(page, `${v} home`);
  await shot(page, `${v}-01-home`);
  await pageHealth(page, `${v} home`);

  // A category narrows the Products, says so, and can be removed.
  const categories = new Set((await textsOf(products.locator('.card-data'))).filter((text) => text.includes(' · ')).map((text) => text.split(' · ')[0]));
  if (categories.size > 1) {
    await page.locator('.filter-group[aria-label="Category"] summary').click();
    const option = page.locator('.filter-group[aria-label="Category"] .filter-option').nth(1);
    const expected = Number(await option.locator('.filter-count').textContent());
    await Promise.all([page.waitForURL(/[?&]category=/), option.click()]);
    const clear = page.locator('.filter-group[aria-label="Category"] .filter-clear');
    await clear.waitFor();
    const shown = await products.count();
    check(`${v} category: narrows to the number on its option`, shown === expected && shown < productHrefs.length && leadingCount(await textOf(page.locator('.result-count'))) === shown, `${shown} of ${productHrefs.length}, option says ${expected}`);
    await shot(page, `${v}-01b-category`);
    await Promise.all([page.waitForURL(/\/website$/), clear.click()]);
    await clear.waitFor({ state: 'detached' });
    check(`${v} category: removing it brings every Product back`, await products.count() === productHrefs.length);
  } else skip(`${v} category filter`, 'fewer than two categories in this library');

  // 2. Find a pattern
  await Promise.all([page.waitForURL(/\/website\/patterns$/), page.locator('nav[aria-label="Website sections"] a', { hasText: 'Patterns' }).click()]);
  const finder = page.getByLabel('Find a pattern');
  await finder.waitFor();
  const status = page.locator('.finder-status');
  const patternCards = page.locator('.flavor-grid .flavor-card');
  const patterns = (await patternCards.evaluateAll((links) => links.map((link) => ({
    href: link.getAttribute('href'),
    title: link.querySelector('.card-title').textContent.trim(),
    counts: link.querySelector('.card-data').textContent.replace(/\s+/g, ' ').trim(),
    frame: link.querySelector('.well').style.aspectRatio,
  })))).map((pattern) => {
    const [, sections, sharedBy] = pattern.counts.match(/^([\d,]+) Sections? · ([\d,]+) products?$/) ?? [];
    return { ...pattern, sections: leadingCount(sections ?? ''), products: leadingCount(sharedBy ?? '') };
  });
  check(`${v} patterns: every card counts its Sections and products`, patterns.length > 0 && patterns.every((pattern) => pattern.sections > 0 && pattern.products > 0), patterns.find((pattern) => !(pattern.sections > 0 && pattern.products > 0))?.counts);
  check(`${v} patterns: every preview is in the Desktop frame`, patterns.every((pattern) => pattern.frame === '16 / 10'), [...new Set(patterns.map((pattern) => pattern.frame))].join(', '));
  check(`${v} patterns: no size switch on a list`, await sizeSwitch.count() === 0);
  // Grouped by task: one jump link per section, counts that add up to the cards shown.
  const groups = await page.locator('.page-type-group').evaluateAll((sections) => sections.map((section) => ({ id: section.id, cards: section.querySelectorAll('.flavor-card').length })));
  const jumps = await page.locator('nav[aria-label="Tasks"] a').evaluateAll((links) => links.map((link) => ({ href: link.getAttribute('href'), count: Number(link.querySelector('.filter-count').textContent) })));
  if (groups.length > 1) {
    check(`${v} patterns: one jump link per task, counts match its section`, jumps.length === groups.length && jumps.every((jump, index) => jump.href === `#${groups[index].id}` && jump.count === groups[index].cards), JSON.stringify({ groups, jumps }));
    const last = groups.at(-1).id;
    await page.locator(`nav[aria-label="Tasks"] a[href="#${last}"]`).click();
    check(`${v} patterns: a jump link brings its section on screen`, await isOnScreen(page.locator(`#${last} h2`)));
    await page.evaluate(() => window.scrollTo(0, 0));
    if (isPhone) {
      const row = await page.locator('nav[aria-label="Tasks"] .filter-options').evaluate((list) => ({ scrolls: list.scrollWidth > list.clientWidth, mask: getComputedStyle(list).maskImage }));
      if (row.scrolls) check(`${v} patterns: the task row fades at its end`, row.mask.includes('gradient'), row.mask);
      else skip(`${v} patterns: the task row scrolls sideways`, 'every task fits');
    }
  } else skip(`${v} patterns: jump links`, 'one task in this library');
  const listed = patterns.length + await page.locator('.flavor-problems .chip').count();
  check(`${v} patterns: the heading counts every pattern listed`, leadingCount(await textOf(status)) === listed, `${listed} listed, "${await textOf(status)}"`);
  await settleImages(page, `${v} patterns`);
  await shot(page, `${v}-02-patterns`);
  await pageHealth(page, `${v} patterns`);

  await finder.fill('zzzz');
  check(`${v} finder: no-results message`, await page.getByText('No patterns match').isVisible());
  await shot(page, `${v}-02b-finder-empty`);
  await finder.press('Escape');
  check(`${v} finder: Escape clears and keeps focus`, (await finder.inputValue()) === '' && await finder.evaluate((element) => element === document.activeElement));
  await finder.fill('fund list');
  check(`${v} finder: English match`, /^[1-9]\d* of \d+ patterns?$/.test(await textOf(status)), await textOf(status));
  check(`${v} finder: search kept in the address`, new URL(page.url()).searchParams.get('q') === 'fund list', addressOf(page));
  check(`${v} finder: a search hides empty tasks and the jump row`, await page.locator('.page-type-group').count() === 1 && await page.locator('nav[aria-label="Tasks"]').count() === 0);
  // Thai names are not shown, but a Thai search still finds the pattern.
  await finder.fill('กองทุน');
  const fundList = page.locator('.flavor-card[href="/website/patterns/fund-list"]');
  check(`${v} finder: Thai match`, await fundList.isVisible());
  await shot(page, `${v}-02c-finder-results`);
  // Keyboard: Tab from the field to the first result and open it with Enter.
  await finder.focus();
  let reached = false;
  for (let index = 0; index < 12 && !reached; index++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => document.activeElement?.matches('.flavor-card') ?? false);
  }
  const resultRing = await focusRing(page);
  check(`${v} finder: Tab reaches a result with visible focus`, reached && isRing(resultRing), resultRing);
  await fundList.focus();
  await Promise.all([page.waitForURL(/\/patterns\/fund-list$/), page.keyboard.press('Enter')]);
  check(`${v} finder: Enter opens the pattern`, await page.locator('h1', { hasText: 'Fund list' }).waitFor().then(() => true, () => false), addressOf(page));

  // 3. One pattern's list: the one with the most Sections from several products, short enough to look at every card
  const pattern = patterns.filter(({ sections, products: sharedBy }) => sharedBy > 1 && sections > 2 && sections <= 60).sort((a, b) => b.sections - a.sections)[0] ?? patterns[0];
  await page.goto(`${BASE}${pattern.href}`);
  const listUrl = page.url();
  check(`${v} list: no size switch`, await sizeSwitch.count() === 0);
  const listHrefs = await hrefsOf(cards);
  check(`${v} list: every card opens a Desktop Section`, listHrefs.length > 0 && listHrefs.every((href) => isSectionAt(href, 'desktop')), listHrefs.join(' '));
  const lead = await textOf(page.locator('.page-lead'));
  check(`${v} list: counts Desktop Sections as the Patterns page does, and its cards as pages`, new RegExp(`^${pattern.sections} Desktop Sections?, from ${listHrefs.length} pages?$`).test(lead), `"${lead}", ${pattern.counts}, ${listHrefs.length} cards`);
  const sectionsOnCards = async () => (await textsOf(cards.locator('.card-data'))).map(leadingCount);
  const cardSections = await sectionsOnCards();
  check(`${v} list: the cards' Sections add up to it`, sum(cardSections) === pattern.sections, `${cardSections.join(' + ')} vs ${pattern.sections}`);
  const captions = await textsOf(cards.locator('.card-text'));
  check(`${v} list: captions tell the cards apart`, new Set(captions).size === captions.length, captions.join(' | '));
  await settleImages(page, `${v} list`);
  await shot(page, `${v}-03-list`);
  await pageHealth(page, `${v} list`);

  if (pattern.products > 1) {
    const productFilter = page.locator('.filter-group[aria-label="Product"]');
    const options = productFilter.locator('.filter-option');
    const clearFilter = page.locator('.results-bar .text-link');
    await productFilter.locator('summary').click();
    check(`${v} filter: one option per product, and all of them`, await options.count() === pattern.products + 1, `${await options.count()} options, ${pattern.products} products`);
    const expected = Number(await options.nth(1).locator('.filter-count').textContent());
    await Promise.all([page.waitForURL(/[?&]product=/), options.nth(1).click()]);
    await clearFilter.waitFor();
    const filteredHrefs = await hrefsOf(cards);
    const filteredSections = sum(await sectionsOnCards());
    check(`${v} filter: narrows to the number on its option`, filteredSections === expected && filteredSections < pattern.sections && filteredHrefs.every((href) => isSectionAt(href, 'desktop') && href.includes('product=')), `${filteredSections} of ${pattern.sections}, option says ${expected}`);
    check(`${v} filter: the choice is marked`, (await options.nth(1).getAttribute('aria-current')) === 'true');
    await shot(page, `${v}-03b-one-product`);
    await Promise.all([page.waitForURL(listUrl), clearFilter.click()]);
    await clearFilter.waitFor({ state: 'detached' });
    check(`${v} filter: Clear brings every card back`, await cards.count() === listHrefs.length);
    // Tab reaches the last product in the menu, and a link to it shows the choice with the menu closed.
    await productFilter.locator('summary').click();
    await options.first().focus();
    for (let index = 1; index < await options.count(); index++) await page.keyboard.press('Tab');
    const sideways = (element) => element.evaluate((node) => { const box = node.getBoundingClientRect(); return { left: Math.round(box.left), right: Math.round(box.right), focused: node === document.activeElement }; });
    const last = await sideways(options.last());
    check(`${v} filter: Tab reaches the last product, shown whole`, last.focused && last.left >= 0 && last.right <= viewport.width, JSON.stringify(last));
    await page.goto(`${BASE}${await options.last().getAttribute('href')}`);
    const chosen = await sideways(productFilter.locator('.filter-clear'));
    check(`${v} filter: a link to the last product opens with it in view`, chosen.left >= 0 && chosen.right <= viewport.width, JSON.stringify(chosen));
    await page.goto(listUrl);
  } else skip(`${v} product filter`, 'no pattern of 3 to 60 Sections from several products in this library');

  // 4. Open a page's card, one with several Sections when there is one
  const cardIndex = Math.max(0, cardSections.findIndex((sections) => sections > 1));
  const card = page.locator('.screen-grid > li').nth(cardIndex);
  const cardId = await card.getAttribute('id');
  await Promise.all([page.waitForURL(/\/screens\//), card.locator('a').click()]);
  const firstSection = page.url();
  check(`${v} section: a Desktop Section`, isSectionAt(addressOf(page), 'desktop'), addressOf(page));
  check(`${v} section: its image loads`, await imageIsShown(page));
  check(`${v} section: the image is the full file (ADR 0008)`, (await page.locator('.stage img').getAttribute('src')).startsWith('/img/full/'));
  const backLink = page.locator('.back-link');
  check(`${v} section: the back link names the list and the card`, (await textOf(backLink)) === `← Back to ${pattern.title}` && (await backLink.getAttribute('href')) === `${pattern.href}#${cardId}`, await backLink.getAttribute('href'));
  await shot(page, `${v}-04-section`);
  await pageHealth(page, `${v} section`);
  const tooSmall = await smallTargets(page);
  check(`${v} section: targets ≥44px tall`, tooSmall.length === 0, tooSmall.join('; '));
  if (cardSections[cardIndex] > 1) {
    // The page's other Sections, in order, with this one marked.
    const numbers = (await textsOf(page.locator('.section-strip li'))).map((text) => Number(text.replace(/\D+/g, '')));
    check(`${v} section: the page's Sections in order, this one marked`, numbers.length === cardSections[cardIndex] && numbers.every((number, index) => index === 0 || number > numbers[index - 1]) && await page.locator('.section-strip a[aria-current="page"]').count() === 1, numbers.join(', '));
  } else skip(`${v} section: the page's other Sections`, 'no page with several Sections of this pattern');

  // 5. Step through the list
  const pagerCount = () => textOf(page.locator('.pager-count'));
  const pagerHrefs = () => hrefsOf(page.locator('.pager a'));
  if (pattern.sections > 1) {
    const [start, total] = (await pagerCount()).split(' / ').map(Number);
    check(`${v} steps: the position counts this list`, total === pattern.sections && start >= 1 && start <= total, await pagerCount());
    const neighbours = await pagerHrefs();
    check(`${v} steps: Previous and Next stay on Desktop`, neighbours.length > 0 && neighbours.every((href) => isSectionAt(href, 'desktop')), neighbours.join(' '));
    await page.keyboard.press('ArrowRight');
    await page.waitForURL((url) => url.href !== firstSection).catch(() => {});
    const secondSection = page.url();
    check(`${v} steps: → goes one on`, await pagerCount() === `${start + 1} / ${total}` && secondSection !== firstSection, `${await pagerCount()} · ${addressOf(page)}`);
    await page.keyboard.press('ArrowLeft');
    await page.waitForURL(firstSection).catch(() => {});
    check(`${v} steps: ← goes back`, page.url() === firstSection, addressOf(page));

    // Quick steps all count, each from where the visitor is heading, and the page catches up:
    // → ← ends where it started, → → ← ends one on, and two quick clicks on Next go two on.
    // Pressed straight after landing, while the arrival's view transition may still be running.
    async function endsOn(url, count, label) {
      await page.waitForURL(url).catch(() => {});
      await page.waitForTimeout(800); // anything still in flight would land within this
      const shown = await pagerCount();
      check(`${v} steps: ${label}`, page.url() === url && shown === count, `${addressOf(page)} · ${shown}`);
    }
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await endsOn(firstSection, `${start} / ${total}`, 'quick → ← ends where it started');
    if (total - start >= 2) {
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowLeft');
      await endsOn(secondSection, `${start + 1} / ${total}`, 'quick → → ← ends one on');
      // Open the Section from its list again, so Back has the list to return to.
      await page.goto(listUrl);
      await Promise.all([page.waitForURL(firstSection), page.locator(`[id="${cardId}"] a`).click()]);
      await page.locator('.stage img').waitFor();
      const box = await page.locator('a[rel="next"]').boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForFunction((expected) => document.querySelector('.pager-count')?.textContent.trim() === expected, `${start + 2} / ${total}`).catch(() => {});
      await page.waitForTimeout(800);
      check(`${v} steps: two quick clicks on Next go two on`, await pagerCount() === `${start + 2} / ${total}`, await pagerCount());
      // Steps replace the history entry, so the browser's Back returns to the list in one press.
      await page.goBack();
      await page.waitForURL(listUrl).catch(() => {});
      check(`${v} steps: Back returns to the list in one press`, page.url() === listUrl, addressOf(page));
      await page.goto(firstSection);
    } else skip(`${v} steps: two on from here`, 'the list ends too soon');
  } else {
    check(`${v} steps: no arrows on a list of one`, await page.locator('.pager').count() === 0);
    skip(`${v} steps`, 'no list of several Sections in this library');
  }

  // 6. Full size, offered only when the page shows the image smaller than its file
  await imageIsShown(page);
  const image = await page.locator('.stage img').evaluate((element) => ({ shown: element.clientWidth, natural: element.naturalWidth }));
  const fullSize = page.getByRole('button', { name: 'View full size' });
  if (image.shown < image.natural * 0.9) {
    await fullSize.click();
    const fit = page.getByRole('button', { name: 'Fit to screen' });
    await fit.waitFor();
    await page.waitForTimeout(350); // the image grows for up to 300 ms
    const stage = page.locator('.stage');
    const grown = await page.locator('.stage img').evaluate((element) => element.clientWidth);
    check(`${v} zoom: the image at its own width`, grown >= image.natural * 0.95, `${image.shown}px → ${grown}px of ${image.natural}px`);
    check(`${v} zoom: focus moves to the image`, await stage.evaluate((element) => element === document.activeElement));
    await pageHealth(page, `${v} zoomed`);
    await page.screenshot({ path: path.join(OUT, `${v}-05-zoomed.png`) });
    const zoomedUrl = page.url();
    const scrollLeft = () => stage.evaluate((element) => element.scrollLeft);
    const hidden = await stage.evaluate((element) => element.scrollWidth - element.clientWidth);
    const right = page.getByRole('button', { name: 'Pan right' });
    if (hidden > 0) {
      check(`${v} zoom: right edge shaded while more is hidden`, await page.locator('.stage-frame[data-more-right]').count() === 1);
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(400);
      check(`${v} zoom: arrows pan the image, not the list`, page.url() === zoomedUrl && await scrollLeft() > 0);
      for (let press = 0; press < 8 && !(await right.isDisabled()); press++) {
        await right.click();
        await page.waitForTimeout(600);
      }
      check(`${v} zoom: Pan right reaches the rest`, await scrollLeft() >= hidden - 1, `${await scrollLeft()} of ${hidden}`);
      check(`${v} zoom: left edge shaded, right edge clear at the end`, await page.locator('.stage-frame[data-more-left]:not([data-more-right])').count() === 1);
    } else {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(400);
      check(`${v} zoom: arrows do not leave the image`, page.url() === zoomedUrl);
      check(`${v} zoom: Pan right is off when nothing is hidden sideways`, await right.isDisabled());
    }
    // Scrolled to the end of a long image, the way back out is still there and nothing covers it.
    const isTall = await stage.evaluate((element) => { window.scrollBy(0, element.getBoundingClientRect().bottom - window.innerHeight); return element.clientHeight > window.innerHeight; });
    if (isTall) {
      await page.waitForTimeout(200);
      const isReachable = await fit.evaluate((button) => { const box = button.getBoundingClientRect(); return button.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)); });
      check(`${v} zoom: Fit to screen stays in reach at the end of a long image`, isReachable, JSON.stringify(await fit.boundingBox()));
    } else skip(`${v} zoom: the toolbar on a long image`, 'the image fits in the window');
    await page.keyboard.press('Escape');
    check(`${v} zoom: Escape fits it again`, await fullSize.waitFor().then(() => true, () => false));
  } else {
    check(`${v} zoom: not offered for an image at its own width`, await fullSize.count() === 0, `${image.shown}px of ${image.natural}px`);
    skip(`${v} zoom`, 'the image is no wider than the page');
  }

  // 7. The back link returns to the same list, at the card
  await Promise.all([page.waitForURL((url) => url.pathname === pattern.href), backLink.click()]);
  await page.waitForTimeout(400);
  check(`${v} return: the back link lands on the card`, page.url() === `${listUrl}#${cardId}` && await isOnScreen(page.locator(`[id="${cardId}"]`)), addressOf(page));

  // 8. The browser's Back returns to the last card of the list, where the visitor had scrolled to
  await page.goto(listUrl);
  const lastCard = page.locator('.screen-grid > li').last();
  await lastCard.scrollIntoViewIfNeeded();
  const listScroll = await page.evaluate(() => window.scrollY);
  await Promise.all([page.waitForURL(/\/screens\//), lastCard.locator('a').click()]);
  await page.locator('.stage img').waitFor();
  await page.goBack();
  await page.waitForURL(listUrl);
  await page.waitForTimeout(400);
  const backScroll = await page.evaluate(() => window.scrollY);
  check(`${v} return: Back keeps the list and its scroll`, Math.abs(backScroll - listScroll) < 100 && await isOnScreen(lastCard), `list ${listScroll}px, after Back ${backScroll}px`);

  // 9. The Section's Product, at Desktop and Mobile
  await page.goto(firstSection);
  const productLink = page.locator('.facts a[href^="/website/"]');
  const productName = await textOf(productLink);
  await Promise.all([page.waitForURL(/\/website\/[^/]+\/\d{4}-\d{2}$/), productLink.click()]);
  await page.locator('h1', { hasText: productName }).waitFor();
  const productUrl = page.url();
  const strip = page.locator('.page-strip a');
  const checkedSize = () => textOf(sizeSwitch.locator('[aria-checked="true"]'));
  check(`${v} product: opens on Pages at Desktop`, await checkedSize() === 'Desktop' && (await textOf(page.locator('.tabs a[aria-current="page"]'))) === 'Pages', addressOf(page));
  const desktopStrip = await hrefsOf(strip);
  check(`${v} product: the page's Sections are Desktop`, desktopStrip.length > 0 && desktopStrip.every((href) => isSectionAt(href, 'desktop')), desktopStrip.join(' '));
  await settleImages(page, `${v} product`);
  await shot(page, `${v}-06-product`);
  await pageHealth(page, `${v} product`);

  // The sidebar picks a page; on phones it is a select. The choice is in the address, and Back undoes it.
  const pageItems = page.locator('.item-tree a');
  const pageCount = await pageItems.count();
  check(`${v} product: the header counts the pages listed`, leadingCount(await textOf(page.locator('.product-lead'))) === pageCount, `${pageCount} pages`);
  if (pageCount > 1) {
    const second = await pageItems.nth(1).getAttribute('href');
    const name = await textOf(pageItems.nth(1).locator('.item-tree-label'));
    const pick = isPhone ? page.locator('.item-select select').selectOption({ index: 1 }) : pageItems.nth(1).click();
    await Promise.all([page.waitForURL(`${BASE}${second}`), pick]);
    check(`${v} product: picking a page shows it`, await page.locator('.pane-head h2', { hasText: name }).waitFor().then(() => true, () => false), name);
    await page.goBack();
    await page.waitForURL(productUrl).catch(() => {});
    check(`${v} product: Back returns to the page before`, page.url() === productUrl, addressOf(page));
  } else skip(`${v} product: picking a page`, 'one page in this Product');

  // The switch is one tab stop; an arrow key moves it.
  await sizeSwitch.getByRole('radio', { name: 'Desktop' }).focus();
  await Promise.all([page.waitForURL(/[?&]device=mobile/), page.keyboard.press('ArrowRight')]);
  const switchRing = await focusRing(page);
  const mobileFocused = await sizeSwitch.getByRole('radio', { name: 'Mobile' }).evaluate((element) => element === document.activeElement);
  check(`${v} switch: → chooses Mobile, focused and marked`, await checkedSize() === 'Mobile' && mobileFocused && isRing(switchRing), switchRing);
  await page.locator('.page-strip-mobile, .product-pane .empty').waitFor();
  const inProduct = await hrefsOf(page.locator('.tabs a, .item-tree a'));
  check(`${v} switch: tabs and pages stay on Mobile`, inProduct.length >= 3 && inProduct.every((href) => isAtSize(href, 'mobile')), inProduct.filter((href) => !isAtSize(href, 'mobile')).join(' '));
  const mobileStrip = await hrefsOf(strip);
  const mobileUrl = page.url();
  if (mobileStrip.length > 0) {
    check(`${v} switch: the page's Sections are Mobile`, mobileStrip.every((href) => isSectionAt(href, 'mobile')), mobileStrip.join(' '));
    await settleImages(page, `${v} product at Mobile`);
    await shot(page, `${v}-07-product-mobile`);
    await pageHealth(page, `${v} product at Mobile`);

    // A Mobile Section steps through its page and goes back to the Product at Mobile.
    await Promise.all([page.waitForURL(/\/screens\//), strip.first().click()]);
    check(`${v} mobile section: opens at Mobile`, isSectionAt(addressOf(page), 'mobile') && await imageIsShown(page), addressOf(page));
    await shot(page, `${v}-08-mobile-section`);
    await pageHealth(page, `${v} mobile section`);
    if (mobileStrip.length > 1) {
      check(`${v} mobile section: the position counts its page`, await pagerCount() === `1 / ${mobileStrip.length}`, await pagerCount());
      await page.keyboard.press('ArrowRight');
      await page.waitForURL(`${BASE}${mobileStrip[1]}`).catch(() => {});
      check(`${v} mobile section: → stays on the page at Mobile`, addressOf(page) === mobileStrip[1], addressOf(page));
      await page.keyboard.press('ArrowLeft');
      await page.waitForURL(`${BASE}${mobileStrip[0]}`).catch(() => {});
    } else skip(`${v} mobile section: steps`, 'one Mobile Section on this page');
    const mobilePath = new URL(page.url()).pathname;
    await Promise.all([page.waitForURL((url) => url.pathname === new URL(productUrl).pathname), backLink.click()]);
    check(`${v} mobile section: the back link returns to the Product at Mobile`, isAtSize(page.url(), 'mobile') && await checkedSize() === 'Mobile', addressOf(page));
    // Patterns are listed at Desktop only, so a Mobile Section opened with no list goes back to its Product.
    await page.goto(`${BASE}${mobilePath}`);
    const mobileBack = await backLink.getAttribute('href');
    check(`${v} direct entry: a Mobile Section goes back to its Product at Mobile`, mobileBack.startsWith(new URL(productUrl).pathname) && isAtSize(mobileBack, 'mobile'), mobileBack);
  } else skip(`${v} mobile section`, `${productName} has no Mobile pages`);
  // The switch replaces the history entry, so one Back leaves the Product.
  await page.goto(firstSection);
  await Promise.all([page.waitForURL(productUrl), productLink.click()]);
  await Promise.all([page.waitForURL(mobileUrl), sizeSwitch.getByRole('radio', { name: 'Mobile' }).click()]);
  await page.goBack();
  await page.waitForURL(firstSection).catch(() => {});
  check(`${v} switch: Back returns to the Section it was opened from`, page.url() === firstSection, addressOf(page));

  // 10. A Product with nothing at the chosen size says so and offers the other. No page lists these Products, so
  // they are named here: the first is in the example library, the others in the full one.
  let isOffered = false;
  for (const id of ['example-shop.test', 'lemon8-app.com', 'psschool.in.th']) {
    const response = await page.request.get(`${BASE}/website/${id}?device=mobile`);
    if (response.status() === 404 || !(await response.text()).includes('No Mobile pages')) continue;
    await page.goto(response.url());
    check(`${v} empty size: says the Product has no Mobile pages`, /has no Mobile pages in \w+ \d{4}; it has \d+ pages? at Desktop size\./.test(await textOf(page.locator('.product-pane .empty'))) && await strip.count() === 0, await textOf(page.locator('.product-pane .empty')));
    await shot(page, `${v}-09-empty-size`);
    await Promise.all([page.waitForURL((url) => isAtSize(url.href, 'desktop')), page.getByRole('link', { name: 'Show Desktop' }).click()]);
    await strip.first().waitFor();
    check(`${v} empty size: the link shows Desktop`, (await hrefsOf(strip)).every((href) => isSectionAt(href, 'desktop')), addressOf(page));
    isOffered = true;
    break;
  }
  if (!isOffered) skip(`${v} empty size`, 'every named Product has Mobile pages, or is not in this library');

  // 11. Direct entry with no list, and an edited address
  const sectionPath = new URL(firstSection).pathname;
  await page.goto(`${BASE}${sectionPath}`);
  check(`${v} direct entry: a Desktop Section goes back to its pattern`, (await backLink.getAttribute('href')) === `${pattern.href}#${cardId}`, await backLink.getAttribute('href'));
  const edited = await page.goto(`${BASE}${sectionPath}?in=https://example.com&product=example.com&month=example.com`);
  const allHrefs = await hrefsOf(page.locator('a'));
  check(`${v} edited address: the Section still opens, and no link is built from it`, edited.status() === 200 && await backLink.count() === 1 && !allHrefs.some((href) => href.includes('example.com')));

  for (const other of ['/about', '/takedown']) {
    await page.goto(`${BASE}${other}`);
    await pageHealth(page, `${v} ${other}`);
  }

  // The steps below fail on purpose (a blocked image, 404s), so judge console errors here.
  check(`${v} no console or page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));

  // 12. A failed image says so and can be retried
  await page.route('**/img/full/**', (route) => route.abort());
  await page.goto(`${BASE}${sectionPath}`);
  check(`${v} failed image: message shown`, await page.locator('.stage').getByText("Image didn't load").waitFor().then(() => true, () => false));
  await shot(page, `${v}-10-image-failed`);
  await page.unroute('**/img/full/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  check(`${v} failed image: retry loads it`, await imageIsShown(page));

  // 13. Unknown addresses are real 404s
  for (const missing of ['/nope', '/website/nope', '/website/patterns/nope', '/screens/nope']) {
    const response = await page.goto(`${BASE}${missing}`);
    check(`${v} ${missing} is 404`, response.status() === 404, String(response.status()));
  }
  await englishOnly(page, `${v} 404 page`);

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
const failed = results.filter((result) => result.ok === false);
const skipped = results.filter((result) => result.ok === null);
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
console.log(`\n${results.length - failed.length - skipped.length}/${results.length - skipped.length} checks passed, ${skipped.length} skipped; screenshots in ${OUT}`);
process.exit(failed.length ? 1 : 0);
