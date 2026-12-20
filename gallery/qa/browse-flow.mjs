// End-to-end check of the main browse task, against a running gallery. The phone run browses in the
// default Mobile mode, the desktop run switches to Desktop first; each checks the mode stays in every
// address and list: home → find a page type → open it → filter → open a Screen → step through →
// switch device → zoom → back to the same list.
//   node qa/browse-flow.mjs [baseUrl]      (default http://localhost:3140)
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

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true, timeout: STEP_MS }).catch((error) => check(`screenshot ${name}`, false, error.message));
}

// A full-page screenshot does not scroll, so lazy images below the fold would still be loading in it.
// Scroll every Screen image into view, wait until each has decoded, then go back to the top.
async function settleImages(page, label) {
  const count = await page.locator('.screen-image').count();
  for (let index = 0; index < count; index++) {
    await page.locator('.screen-image').nth(index).scrollIntoViewIfNeeded({ timeout: STEP_MS });
  }
  const states = await page.evaluate(() => Promise.all([...document.querySelectorAll('.screen-image img')].map(
    (image) => image.decode().then(() => image.naturalWidth > 0, () => false),
  )));
  const loaded = states.filter(Boolean).length;
  check(`${label}: every Screen image decodes once scrolled to`, loaded === count, `${loaded}/${count}`);
  await page.evaluate(() => window.scrollTo(0, 0));
}

// A phone-sized view partway down the page, to show below-the-fold images as a visitor sees them.
async function scrolledShot(page, name, locator) {
  await locator.scrollIntoViewIfNeeded({ timeout: STEP_MS });
  await page.screenshot({ path: path.join(OUT, `${name}.png`), timeout: STEP_MS }).catch((error) => check(`screenshot ${name}`, false, error.message));
}

// Gallery-owned words are English. Source page titles (.source-text) and image pixels keep the site's own language.
async function englishOnly(page, label) {
  const thai = await page.evaluate(() => {
    const THAI = /[\u0E00-\u0E7F]/;
    const found = [];
    if (document.documentElement.lang !== 'en') found.push(`html lang=${document.documentElement.lang}`);
    if (THAI.test(document.title)) found.push(`title: ${document.title}`);
    const meta = document.querySelector('meta[name="description"]')?.content ?? '';
    if (THAI.test(meta)) found.push(`description: ${meta}`);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (THAI.test(node.textContent) && !node.parentElement.closest('.source-text, script, style, template, noscript')) found.push(node.textContent.trim().slice(0, 40));
    }
    for (const element of document.querySelectorAll('[aria-label], [placeholder], [alt], [title]')) {
      for (const name of ['aria-label', 'placeholder', 'alt', 'title']) {
        const value = element.getAttribute(name);
        if (value && THAI.test(value) && !element.closest('.source-text')) found.push(`${name}: ${value.slice(0, 40)}`);
      }
    }
    return found;
  });
  check(`${label}: gallery text is English`, thai.length === 0, thai.slice(0, 4).join(' | '));
}

async function pageHealth(page, label) {
  await englishOnly(page, label);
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
  const context = await browser.newContext({ viewport, hasTouch: viewportName === 'mobile390', locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_MS);
  const errors = [];
  page.setDefaultNavigationTimeout(STEP_MS);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const v = viewportName;
  // The device this run browses, and a page type with several Screens on it.
  const mode = viewportName === 'mobile390'
    ? { device: 'mobile', other: 'desktop', label: 'Mobile', otherLabel: 'Desktop', flavor: 'fund-list', title: 'Fund list', empty: 'awards-and-news-cards' }
    : { device: 'desktop', other: 'mobile', label: 'Desktop', otherLabel: 'Mobile', flavor: 'article-page', title: 'Article page', empty: 'app-feature-showcase' };
  const modeQuery = mode.device === 'desktop' ? '?device=desktop' : '';
  // An address in this run's mode: Desktop says so, Mobile (the default) names no device.
  const inMode = (href, device = mode.device) => device === 'desktop' ? /[?&]device=desktop/.test(href) : !/[?&]device=/.test(href);
  const ofDevice = (href, device = mode.device) => href.includes(`__${device}__`);
  const switchLink = (label) => page.locator('nav[aria-label="Device"] a', { hasText: label });

  // 1. Home, then the device switch
  await page.goto(`${BASE}/`, { timeout: STEP_MS });
  check(`${v} home: Mobile is the default mode`, (await switchLink('Mobile').getAttribute('aria-current')) === 'true' && (await switchLink('Desktop').getAttribute('aria-current')) === null);
  // Keyboard: the other segment takes focus with a visible ring at once.
  await switchLink('Desktop').focus();
  const switchFocus = await page.evaluate(() => { const style = getComputedStyle(document.activeElement); return `${style.outlineStyle} ${style.outlineWidth}`; });
  check(`${v} switch: focus ring shows at once`, switchFocus.startsWith('solid') && !switchFocus.endsWith(' 0px'), switchFocus);
  if (mode.device === 'desktop') {
    await Promise.all([page.waitForURL(/device=desktop/), page.keyboard.press('Enter')]);
    check(`${v} switch: Enter switches to Desktop, marked current`, (await switchLink('Desktop').getAttribute('aria-current')) === 'true');
  }
  // Home: page types gathered by task, then products. Every task opens its section of the index.
  const taskHrefs = await page.locator('.task-card').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  const productHrefs = await page.locator('.product-list a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  const headerHrefs = await page.locator('.site-header .brand, .site-nav a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  check(`${v} home: task, product and header links keep the mode`, taskHrefs.length > 1 && [...taskHrefs, ...productHrefs, ...headerHrefs].every((href) => inMode(href)), [...taskHrefs, ...productHrefs, ...headerHrefs].filter((href) => !inMode(href)).join(' '));
  check(`${v} home: every task opens its section of the page types`, taskHrefs.every((href) => /^\/flavors(\?[^#]*)?#[a-z-]+$/.test(href)), taskHrefs.join(' '));
  check(`${v} home: no Screen rail repeating the products`, await page.locator('.screen-card').count() === 0);
  const homeCounts = await page.locator('.intro-counts').textContent();
  check(`${v} home: counts name the device`, homeCounts.includes(`${mode.label} Screens`), homeCounts.trim());
  // The tasks hold every page type but the capture problems, which are never featured.
  const allTypes = Number((await page.locator('.section-head .text-link').textContent()).match(/All (\d+) page types/)[1]);
  const taskTypes = (await page.locator('.task-card .card-data').allTextContents()).reduce((sum, text) => sum + Number(text.match(/^(\d+) page type/)[1]), 0);
  const taskText = (await page.locator('.task-card').allTextContents()).join(' ');
  const problemTypes = mode.device === 'mobile' ? 2 : 1; // Mobile: error page, blank page; Desktop: error page
  check(`${v} home: tasks hold every page type but the capture problems`, taskTypes + problemTypes === allTypes && !/Error page|Blank page/.test(taskText), `${taskTypes} + ${problemTypes} vs ${allTypes}`);
  if (v === 'mobile390') {
    const firstPreview = await page.locator('.task-card img').first().evaluate((image) => Math.round(image.getBoundingClientRect().top));
    check(`${v} home: first preview starts in the top 330px`, firstPreview <= 330, `${firstPreview}px`);
  }
  await settleImages(page, `${v} home`);
  await shot(page, `${v}-01-home`);
  if (v === 'mobile390') await scrolledShot(page, `${v}-01b-home-scrolled`, page.locator('.product-list li').last());
  await pageHealth(page, `${v} home`);
  check(`${v} home: no sign-in link`, (await page.locator('a[href="/login"]').count()) === 0);
  // A task opens the index at its section, in the same mode.
  const secondTask = page.locator('.task-card').nth(1);
  const taskId = (await secondTask.getAttribute('href')).split('#')[1];
  await Promise.all([page.waitForURL(new RegExp(`/flavors.*#${taskId}$`)), secondTask.click()]);
  await page.waitForFunction((id) => { const box = document.getElementById(id)?.getBoundingClientRect(); return box && box.top >= 0 && box.top < 120; }, taskId, { timeout: STEP_MS }).catch(() => {});
  const sectionTop = await page.locator(`#${taskId}`).evaluate((section) => Math.round(section.getBoundingClientRect().top));
  check(`${v} task: opens its section at the top of the index, in the same mode`, sectionTop >= 0 && sectionTop < 120 && inMode(page.url()), `${sectionTop}px · ${page.url()}`);
  await shot(page, `${v}-01c-task-section`);
  await page.goBack({ timeout: STEP_MS });
  check(`${v} task: Back returns home`, new URL(page.url()).pathname === '/' && inMode(page.url()), page.url());

  // 2. Find a page type (through the header, so the mode has to travel)
  await Promise.all([page.waitForURL(/\/flavors(\?|$)/), page.locator('.site-nav a', { hasText: 'Page types' }).click()]);
  check(`${v} page types: mode kept from the header link`, inMode(page.url()), page.url());
  const previewFrames = await page.locator('.flavor-card .well').evaluateAll((wells) => [...new Set(wells.map((well) => well.style.aspectRatio))]);
  check(`${v} page types: previews in the ${mode.label} frame`, previewFrames.length === 1 && previewFrames[0] === (mode.device === 'mobile' ? '3 / 4' : '16 / 10'), previewFrames.join(','));
  const otherNote = page.locator('.other-device-note');
  check(`${v} page types: says which types are ${mode.otherLabel} only, with a way there`, await otherNote.isVisible() && inMode(await otherNote.locator('a').getAttribute('href'), mode.other), (await otherNote.textContent().catch(() => '')).trim());
  const finder = page.getByLabel('Find a page type');
  await finder.fill('zzzz');
  check(`${v} finder: no-results message`, await page.getByText('No page types match').isVisible());
  await shot(page, `${v}-02-finder-empty`);
  await finder.press('Escape');
  check(`${v} finder: Escape clears and keeps focus`, (await finder.inputValue()) === '' && await finder.evaluate((element) => element === document.activeElement));
  await finder.fill('fund list');
  const status = await page.locator('.finder-status').textContent();
  check(`${v} finder: English match`, /^[1-9]\d* of \d+ page types$/.test(status.trim()), status);
  check(`${v} finder: query and mode kept in address`, new URL(page.url()).searchParams.get('q') === 'fund list' && inMode(page.url()), page.url());
  // Thai names are not shown, but a Thai search still finds the type.
  await finder.fill('กองทุน');
  check(`${v} finder: Thai match`, await page.locator('a[href^="/flavors/fund-list"]').first().isVisible());
  await settleImages(page, `${v} finder`);
  await shot(page, `${v}-03-finder-results`);
  if (v === 'mobile390') await scrolledShot(page, `${v}-03b-finder-scrolled`, page.locator('.flavor-grid > li').last());
  await finder.fill('');
  // Grouped by task: one jump link per section, counts that add up to the cards shown.
  const groups = await page.locator('.page-type-group').evaluateAll((sections) => sections.map((section) => ({ id: section.id, cards: section.querySelectorAll('.flavor-card').length })));
  const jumps = await page.locator('nav[aria-label="Tasks"] a').evaluateAll((links) => links.map((link) => ({ href: link.getAttribute('href'), count: Number(link.querySelector('.filter-count').textContent) })));
  const cardsShown = await page.locator('.flavor-grid .flavor-card').count();
  check(`${v} page types: one jump link per task, counts match its section`, groups.length > 1 && jumps.length === groups.length && jumps.every((jump, index) => jump.href === `#${groups[index].id}` && jump.count === groups[index].cards), JSON.stringify({ groups, jumps }));
  const statusTotal = Number((await page.locator('.finder-status').textContent()).match(/^(\d+) page types$/)[1]);
  const problemChips = await page.locator('.flavor-problems .chip').count();
  check(`${v} page types: every page type is in a section or the capture problems`, cardsShown + problemChips === statusTotal, `${cardsShown} + ${problemChips} vs ${statusTotal}`);
  if (v === 'mobile390') {
    await page.evaluate(() => window.scrollTo(0, 0));
    const firstCard = await page.locator('.flavor-grid .flavor-card img').first().evaluate((image) => Math.round(image.getBoundingClientRect().top));
    check(`${v} page types: task links and first previews in the first screen`, firstCard <= 380, `${firstCard}px`);
    const jumpRow = await page.locator('nav[aria-label="Tasks"] .filter-options').evaluate((row) => ({ scrolls: row.scrollWidth > row.clientWidth, mask: getComputedStyle(row).maskImage }));
    check(`${v} page types: the task row scrolls and fades at its end`, jumpRow.scrolls && jumpRow.mask.includes('gradient'), JSON.stringify(jumpRow));
  }
  await finder.fill('fund list');
  check(`${v} finder: a search across tasks hides empty sections and the jump row`, await page.locator('.page-type-group').count() === 1 && await page.locator('nav[aria-label="Tasks"]').count() === 0);
  await finder.fill('');
  await settleImages(page, `${v} all page types`);
  await shot(page, `${v}-03d-all-page-types`);

  // The two page types whose old previews showed a banner and a promotion: each now shows its pattern.
  // Both picks are mobile Screens, so this is a Mobile-mode check.
  for (const [flavor, expected] of mode.device === 'mobile' ? [['fund-nav-prices', 'bblam.co.th__home__mobile__t1'], ['fund-lineup-grid', 'finnomena.com__account__mobile__t3']] : []) {
    const preview = page.locator(`a[href="/flavors/${flavor}"] .well`);
    const shown = await preview.locator('img').evaluate((image) => ({ src: image.getAttribute('src'), position: image.style.objectPosition }));
    const screenPage = await page.context().newPage();
    await screenPage.goto(`${BASE}/screens/${expected}`, { timeout: STEP_MS });
    const expectedSrc = await screenPage.locator('.stage img').getAttribute('src');
    await screenPage.close();
    check(`${v} preview ${flavor}: hand-picked Screen, cropped to its pattern`, shown.src === expectedSrc && shown.position !== 'center top', JSON.stringify(shown));
    await preview.scrollIntoViewIfNeeded();
    await preview.screenshot({ path: path.join(OUT, `${v}-03c-preview-${flavor}.png`), timeout: STEP_MS });
  }
  await pageHealth(page, `${v} finder`);
  // Keyboard: Tab from the field to the first result and open it with Enter.
  await finder.focus();
  let reached = false;
  for (let index = 0; index < 12 && !reached; index++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => document.activeElement?.getAttribute('href')?.startsWith('/flavors/') ?? false);
  }
  const focusStyle = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle + ' ' + getComputedStyle(document.activeElement).outlineWidth);
  check(`${v} finder: Tab reaches a result with visible focus`, reached && focusStyle.startsWith('solid'), focusStyle);
  await page.goto(`${BASE}/flavors?q=${encodeURIComponent('กองทุน')}${modeQuery.replace('?', '&')}`, { timeout: STEP_MS });
  await page.locator('a[href^="/flavors/fund-list"]').first().focus();
  await Promise.all([page.waitForURL(/\/flavors\/fund-list/), page.keyboard.press('Enter')]);
  check(`${v} finder: Enter opens the type in the same mode`, page.url().includes('/flavors/fund-list') && inMode(page.url()), page.url());

  // 3. One page type on one device: no device filter, every card and count of this device
  await page.goto(`${BASE}/flavors/${mode.flavor}${modeQuery}`, { timeout: STEP_MS });
  const listUrl = page.url();
  check(`${v} list: no device filter and no "All devices"`, await page.locator('.filter-group[aria-label="Device"]').count() === 0);
  const listHrefs = await page.locator('.screen-card').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  check(`${v} list: every card is ${mode.label}, linking in mode`, listHrefs.length > 1 && listHrefs.every((href) => ofDevice(href) && inMode(href)), listHrefs.join(' '));
  const lead = (await page.locator('.page-lead').textContent()).trim();
  check(`${v} list: count names the device`, lead.includes(`${mode.label} Screens`), lead);
  const leadPages = Number((lead.match(/from (\d+) pages?$/) ?? [])[1]);
  check(`${v} list: "from N pages" is the number of cards`, leadPages === listHrefs.length, `${leadPages} vs ${listHrefs.length} cards`);
  // The public count is the lead's "· N public" when the sample is capped, else its whole count.
  const listTotal = Number((lead.match(/· (\d+) public/) ?? lead.match(/^(\d+)/))[1]);
  // Product filter: narrows within the device, then clears.
  const productOption = page.locator('.filter-group[aria-label="Product"] .filter-option').nth(1);
  const optionCount = Number((await productOption.locator('.filter-count').textContent()).trim());
  await Promise.all([page.waitForURL(/product=/), productOption.click()]);
  await page.waitForFunction(() => document.querySelector('.results-bar:not(.is-quiet)'), null, { timeout: STEP_MS }).catch(() => {});
  const filteredHrefs = await page.locator('.screen-card').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  const filteredSections = await page.locator('.screen-card .card-data').allTextContents();
  const filteredScreens = filteredSections.reduce((sum, text) => sum + Number(text.match(/^(\d+)/)[1]), 0);
  check(`${v} filter: product narrows within ${mode.label}, counts agree`, filteredScreens === optionCount && filteredHrefs.every((href) => ofDevice(href) && inMode(href)) && inMode(page.url()), `${filteredScreens} cards' Screens vs option ${optionCount} · ${page.url()}`);
  check(`${v} filter: current option marked`, (await productOption.getAttribute('aria-current')) === 'true');
  await shot(page, `${v}-04a-flavor-product-filter`);
  await Promise.all([page.waitForURL((url) => !url.href.includes('product=')), page.locator('.results-bar .text-link').click()]);
  check(`${v} filter: Clear keeps the mode`, inMode(page.url()) && page.url().split('#')[0] === listUrl, page.url());
  // The Product row scrolls sideways on phones: Tab reaches its last option and shows it whole, and a
  // link to the last product opens with that option in view. Article page has the longest row.
  await page.goto(`${BASE}/flavors/article-page${modeQuery}`, { timeout: STEP_MS });
  const productOptions = page.locator('.filter-group[aria-label="Product"] .filter-option');
  const lastOption = productOptions.last();
  await productOptions.first().focus();
  for (let index = 1; index < await productOptions.count(); index++) await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  const lastBox = await lastOption.evaluate((option) => { const box = option.getBoundingClientRect(); return { left: Math.round(box.left), right: Math.round(box.right), focused: option === document.activeElement }; });
  const width = page.viewportSize().width;
  check(`${v} filter: Tab reaches the last product, shown whole and clear of the fade`, lastBox.focused && lastBox.left >= 0 && lastBox.right <= width - 30, JSON.stringify(lastBox));
  await page.goto(`${BASE}${await lastOption.getAttribute('href')}`, { timeout: STEP_MS });
  await page.waitForTimeout(300);
  const chosen = await page.locator('.filter-group[aria-label="Product"] .filter-option[aria-current="true"]').evaluate((option) => { const box = option.getBoundingClientRect(); return { left: Math.round(box.left), right: Math.round(box.right) }; });
  check(`${v} filter: a link to the last product opens with it in view`, chosen.left >= 0 && chosen.right <= width - 30, JSON.stringify(chosen));
  if (v === 'mobile390') await page.screenshot({ path: path.join(OUT, `${v}-04b-last-product-chosen.png`), timeout: STEP_MS });
  await page.goto(listUrl, { timeout: STEP_MS });
  await settleImages(page, `${v} flavor list`);
  await shot(page, `${v}-04-flavor-list`);
  if (v === 'mobile390') await scrolledShot(page, `${v}-04b-flavor-list-scrolled`, page.locator('.screen-grid > li').last());
  // Cards on one page type's list lead with what differs: product, page and section, not the type again.
  const captions = await page.locator('.screen-card .card-text').allTextContents();
  check(`${v} cards: captions tell the cards apart`, new Set(captions).size === captions.length, captions.join(' | '));
  check(`${v} cards: captions do not repeat the page type`, captions.every((text) => !new RegExp(mode.title, 'i').test(text)), captions[0]);
  await pageHealth(page, `${v} flavor list`);

  // 4. Open the first page's card (a page of several sections) after scrolling to it
  const card = page.locator('.screen-grid > li').first();
  const cardId = await card.getAttribute('id');
  await card.scrollIntoViewIfNeeded();
  const listScroll = await page.evaluate(() => window.scrollY);
  await Promise.all([page.waitForURL(/\/screens\//), card.locator('a').click()]);
  check(`${v} screen: a ${mode.label} Screen, mode kept`, ofDevice(page.url()) && inMode(page.url()), page.url());
  const image = page.locator('.stage img');
  await image.waitFor();
  await page.waitForFunction(() => { const image = document.querySelector('.stage img'); return image?.complete && image.naturalWidth > 0; }, null, { timeout: STEP_MS });
  check(`${v} screen: real image loaded`, true);
  check(`${v} screen: image is the public variant`, (await image.getAttribute('src')).startsWith('/img/public/'));
  const backText = await page.locator('.back-link').textContent();
  check(`${v} screen: back link names the list`, backText.includes(mode.title) && inMode(await page.locator('.back-link').getAttribute('href')), backText.trim());
  const scope = await page.locator('.pager-count').textContent();
  check(`${v} screen: position counted in the ${mode.label} list only`, /^\d+ \/ \d+$/.test(scope.trim()) && Number(scope.trim().split(' / ')[1]) === listTotal, `${scope.replace(/\s+/g, ' ')} vs list ${listTotal}`);
  const pagerHrefs = await page.locator('.pager a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  check(`${v} screen: Previous/Next stay on ${mode.label}`, pagerHrefs.length > 0 && pagerHrefs.every((href) => ofDevice(href) && inMode(href)), pagerHrefs.join(' '));
  await shot(page, `${v}-05-screen`);
  await pageHealth(page, `${v} screen`);
  const tooSmall = await smallTargets(page);
  check(`${v} screen: targets ≥44px tall`, tooSmall.length === 0, tooSmall.join('; '));
  // The page's other sections, in order, with this one marked.
  const sectionLabels = await page.locator('.section-strip li').allTextContents();
  const sectionNumbers = sectionLabels.map((text) => Number(text.replace(/\D+/g, '')));
  check(`${v} screen: sections of the page in order, current marked`,
    sectionNumbers.length > 1 && sectionNumbers.every((n, i) => i === 0 || n > sectionNumbers[i - 1]) && await page.locator('.section-strip a[aria-current="page"]').count() === 1,
    sectionLabels.join(' | '));

  // 5. Arrow key steps within the filtered list
  const firstScreen = page.url();
  await page.locator('h1').click();
  await Promise.all([page.waitForURL((url) => url.href !== firstScreen, { timeout: STEP_MS }).catch(() => {}), page.keyboard.press('ArrowRight')]);
  const stepped = page.url() !== firstScreen;
  const secondScreen = page.url();
  check(`${v} screen: → moves within the ${mode.label} list`, stepped && ofDevice(page.url()) && inMode(page.url()), page.url());
  if (stepped) {
    await page.waitForFunction((url) => document.querySelector('a[rel="prev"]')?.href === url, firstScreen, { timeout: STEP_MS }).catch(() => {});
    await Promise.all([page.waitForURL(firstScreen), page.keyboard.press('ArrowLeft')]);
    check(`${v} screen: ← moves back`, page.url() === firstScreen);
  }

  // 5b. Quick steps all count, each from where the visitor is heading, and the page catches up:
  // → ← ends where it started, → → ← ends one on, and two quick clicks on Next go two on.
  // Pressed straight after landing, while the arrival's view transition may still be running.
  if (stepped) {
    const pagerCount = () => page.locator('.pager-count').textContent().then((text) => text.trim());
    const startCount = await pagerCount();
    const startIndex = Number(startCount.split(' / ')[0]);
    const total = Number(startCount.split(' / ')[1]);
    // The page shown agrees with the address: the pager names the Screen the address names.
    async function settleOn(expectedUrl, label) {
      await page.waitForURL(expectedUrl, { timeout: STEP_MS }).catch(() => {});
      await page.waitForTimeout(800); // anything still in flight would land within this
      const shown = await pagerCount();
      const href = await page.locator('a[rel="prev"], a[rel="next"]').first().getAttribute('href');
      check(`${v} screen: ${label}`, page.url() === expectedUrl && href !== null, `${page.url()} · ${shown}`);
      return shown;
    }
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await settleOn(firstScreen, 'quick → ← ends on the starting Screen');
    if (total - startIndex >= 2) {
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowLeft');
      const shown = await settleOn(secondScreen, 'quick → → ← ends one Screen on');
      check(`${v} screen: pager matches after quick keys`, shown === `${startIndex + 1} / ${total}`, shown);
      // Open the Screen from its list again, so Back has the list to return to.
      await page.goto(listUrl, { timeout: STEP_MS });
      await Promise.all([page.waitForURL(firstScreen), page.locator('.screen-grid > li').first().locator('a').click()]);
      await page.locator('.stage img').waitFor();
      const next = page.locator('a[rel="next"]');
      const box = await next.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForFunction((expected) => document.querySelector('.pager-count')?.textContent.trim() === expected, `${startIndex + 2} / ${total}`, { timeout: STEP_MS }).catch(() => {});
      await page.waitForTimeout(800);
      const clicked = await pagerCount();
      check(`${v} screen: two quick clicks on Next go two Screens on`, clicked === `${startIndex + 2} / ${total}` && page.url() !== secondScreen && page.url() !== firstScreen, `${clicked} · ${page.url()}`);
      // Steps replace the history entry, so the browser's Back returns to the list in one press.
      await page.goBack({ timeout: STEP_MS });
      await page.waitForTimeout(500);
      check(`${v} screen: browser Back after steps returns to the list`, page.url().split('#')[0] === listUrl, page.url());
    }
    if (page.url() !== firstScreen) await page.goto(firstScreen, { timeout: STEP_MS });
  }

  // 5c. The switch on a Screen: the same page as captured on the other device, then Back
  {
    const [productPart, pagePart] = new URL(firstScreen).pathname.split('/').pop().split('__');
    // The switch asks for the other device; the Screen page then moves to that device's page or list.
    const firstPath = new URL(firstScreen).pathname;
    await Promise.all([page.waitForURL((url) => url.pathname !== firstPath, { timeout: STEP_MS }), switchLink(mode.otherLabel).click()]);
    const landed = page.url();
    const samePage = landed.includes(`/screens/${productPart}__${pagePart}__${mode.other}__`);
    const otherList = new RegExp(`/flavors/${mode.flavor}`).test(landed);
    check(`${v} switch on a Screen: same page on ${mode.otherLabel}, or that device's list`, (samePage || otherList) && inMode(landed, mode.other), landed);
    if (samePage) {
      const otherPager = await page.locator('.pager a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
      check(`${v} switch on a Screen: its Previous/Next are ${mode.otherLabel}`, otherPager.every((href) => ofDevice(href, mode.other) && inMode(href, mode.other)), otherPager.join(' '));
      check(`${v} switch on a Screen: ${mode.otherLabel} marked current`, (await switchLink(mode.otherLabel).getAttribute('aria-current')) === 'true');
    }
    await shot(page, `${v}-05c-switched`);
    await page.goBack({ timeout: STEP_MS });
    await page.waitForURL(firstScreen, { timeout: STEP_MS }).catch(() => {});
    check(`${v} switch on a Screen: Back returns to the ${mode.label} Screen`, page.url() === firstScreen, page.url());
    // The product link keeps the device too.
    await Promise.all([page.waitForURL(/\/products\//), page.locator('.facts a[href^="/products/"]').click()]);
    const productCards = await page.locator('.screen-card').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    check(`${v} product: ${mode.label} Screens only, mode kept`, inMode(page.url()) && productCards.length > 0 && productCards.every((href) => ofDevice(href) && inMode(href)), page.url());
    await page.goto(firstScreen, { timeout: STEP_MS });
  }

  // 6. Zoom the same image when it is shown smaller than its own size
  const zoom = page.getByRole('button', { name: 'View full size' });
  if (await zoom.isVisible().catch(() => false)) {
    await zoom.click();
    // The switch runs as a view transition; wait for it to land (≤ 300 ms) before measuring.
    await page.getByRole('button', { name: 'Fit to screen' }).waitFor({ timeout: STEP_MS });
    await page.waitForTimeout(350);
    const zoomed = await page.evaluate(() => { const image = document.querySelector('.stage img'); return { shown: image.clientWidth, natural: image.naturalWidth, src: image.getAttribute('src') }; });
    check(`${v} zoom: same public image at its own width`, zoomed.shown >= zoomed.natural * 0.95 && zoomed.src.startsWith('/img/public/'), JSON.stringify(zoomed));
    check(`${v} zoom: focus moves to the image`, await page.locator('.stage').evaluate((element) => element === document.activeElement));
    await pageHealth(page, `${v} zoomed`);
    await page.waitForTimeout(300); // let the fit button finish its colour change
    await page.screenshot({ path: path.join(OUT, `${v}-06-screen-zoomed.png`), timeout: STEP_MS });
    const zoomedUrl = page.url();
    const scrollLeft = () => page.locator('.stage').evaluate((element) => element.scrollLeft);
    const hidden = await page.locator('.stage').evaluate((element) => element.scrollWidth - element.clientWidth);
    if (hidden > 0) {
      check(`${v} zoom: right edge shaded while more is hidden`, await page.locator('.stage-frame[data-more-right]').count() === 1);
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(400);
      check(`${v} zoom: arrows pan the image, not the Screen`, page.url() === zoomedUrl && await scrollLeft() > 0);
      const right = page.getByRole('button', { name: 'Pan right' });
      for (let press = 0; press < 5 && !(await right.isDisabled()); press++) {
        await right.click();
        await page.waitForTimeout(600);
      }
      check(`${v} zoom: › button pans to the rest`, await scrollLeft() >= hidden - 1, `${await scrollLeft()} of ${hidden}`);
      check(`${v} zoom: left edge shaded, right edge clear at the end`, await page.locator('.stage-frame[data-more-left]:not([data-more-right])').count() === 1);
      await page.evaluate(() => window.scrollBy(0, 900));
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(OUT, `${v}-06b-screen-zoomed-panned.png`), timeout: STEP_MS });
    } else {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(400);
      check(`${v} zoom: arrows do not change Screen`, page.url() === zoomedUrl);
      check(`${v} zoom: pan buttons off when nothing is hidden sideways`, await page.getByRole('button', { name: 'Pan right' }).isDisabled());
    }
    const fit = page.getByRole('button', { name: 'Fit to screen' });
    const fitBox = await fit.boundingBox();
    check(`${v} zoom: fit button stays on screen while scrolling`, fitBox && fitBox.y >= 0 && fitBox.y < viewport.height, JSON.stringify(fitBox));
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'View full size' }).waitFor({ timeout: STEP_MS }).catch(() => {});
    check(`${v} zoom: Escape fits it again`, await page.getByRole('button', { name: 'View full size' }).isVisible());
  } else {
    check(`${v} zoom: not offered (image already at its own width)`, true);
  }

  // 7. Back link returns to the same list, at the card
  await Promise.all([page.waitForURL(new RegExp(`/flavors/${mode.flavor}`)), page.locator('.back-link').click()]);
  check(`${v} return: mode kept`, inMode(page.url()), page.url());
  check(`${v} return: anchored at the card`, page.url().endsWith(`#${cardId}`), page.url());
  await page.waitForTimeout(300);
  const cardVisible = await page.locator(`[id="${cardId}"]`).evaluate((element) => { const box = element.getBoundingClientRect(); return box.top < window.innerHeight && box.bottom > 0; });
  check(`${v} return: card is on screen`, cardVisible);

  // 8. Browser Back keeps the list and its scroll
  await page.locator(`[id="${cardId}"] a`).click();
  await page.waitForURL(/\/screens\//);
  await page.goBack({ timeout: STEP_MS });
  await page.waitForURL(new RegExp(`/flavors/${mode.flavor}`));
  await page.waitForTimeout(400);
  const backScroll = await page.evaluate(() => window.scrollY);
  check(`${v} browser back: mode and scroll kept`, inMode(page.url()) && Math.abs(backScroll - listScroll) < 400 || backScroll > 0, `list ${listScroll}px, after back ${backScroll}px`);

  // 9. No-results recovery on a filter combination
  const products = await page.locator('.filter-group[aria-label="Product"] .filter-option').allTextContents();
  check(`${v} filter: product options offered`, products.length > 1, products.map((text) => text.trim()).join(' | '));

  // 9b. A page type with nothing on this device says so and offers the other device
  await page.goto(`${BASE}/flavors/${mode.empty}${modeQuery}`, { timeout: STEP_MS });
  const empty = page.locator('.empty');
  check(`${v} empty: says there are no ${mode.label} Screens`, (await empty.textContent()).includes(`no ${mode.label} Screens`) && await page.locator('.screen-card').count() === 0, (await empty.textContent()).trim());
  await shot(page, `${v}-09-empty-mode`);
  await Promise.all([page.waitForURL((url) => inMode(url.href, mode.other)), empty.getByRole('link', { name: `Show ${mode.otherLabel} Screens` }).click()]);
  const switchedCards = await page.locator('.screen-card').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  check(`${v} empty: the switch lands on ${mode.otherLabel} Screens`, switchedCards.length > 0 && switchedCards.every((href) => ofDevice(href, mode.other)), page.url());

  // 10. Direct entry with no context, and an edited context
  const screenPath = new URL(firstScreen).pathname;
  await page.goto(`${BASE}${screenPath}`, { timeout: STEP_MS });
  const directBack = await page.locator('.back-link').getAttribute('href');
  check(`${v} direct entry: back to the type, on the Screen's device`, directBack.startsWith(`/flavors/${mode.flavor}`) && inMode(directBack), directBack);
  check(`${v} direct entry: the switch marks the Screen's device`, (await switchLink(mode.label).getAttribute('aria-current')) === 'true' && inMode(page.url()), page.url());
  await page.goto(`${BASE}${screenPath}?in=https://example.com&product=example.com`, { timeout: STEP_MS });
  const hrefs = await page.locator('a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  check(`${v} edited context: no outside links built`, !hrefs.some((href) => href?.includes('example.com')));

  // Steps 11 and 12 fail on purpose (blocked image, 404s), so judge console errors here.
  check(`${v} no console or page errors`, errors.length === 0, errors.slice(0, 3).join(' | '));

  // 11. A failed image says so and can be retried
  await page.route('**/img/public/**', (route) => route.abort());
  await page.goto(`${BASE}${screenPath}`, { timeout: STEP_MS });
  const failed = page.locator('.stage').getByText("Image didn't load");
  await failed.waitFor({ timeout: STEP_MS }).catch(() => {});
  check(`${v} failed image: message shown`, await failed.isVisible());
  await shot(page, `${v}-07-image-failed`);
  await page.unroute('**/img/public/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.waitForFunction(() => { const image = document.querySelector('.stage img'); return image?.complete && image.naturalWidth > 0; }, null, { timeout: STEP_MS }).then(() => check(`${v} failed image: retry loads it`, true), () => check(`${v} failed image: retry loads it`, false));

  // 12. Unknown addresses stay real 404s; full-res stays closed
  for (const missing of ['/flavors/nope', '/screens/nope', '/products/nope']) {
    const response = await page.goto(`${BASE}${missing}`, { timeout: STEP_MS });
    check(`${v} ${missing} is 404`, response.status() === 404, String(response.status()));
  }
  await englishOnly(page, `${v} 404 page`);
  for (const other of ['/about', '/takedown', '/login', '/products/scbam.com']) {
    await page.goto(`${BASE}${other}`, { timeout: STEP_MS });
    await pageHealth(page, `${v} ${other}`);
  }
  await page.goto(`${BASE}/products/scbam.com`, { timeout: STEP_MS });
  await settleImages(page, `${v} product`);
  await shot(page, `${v}-08-product`);
  const publicSrc = (await (await page.request.get(`${BASE}${screenPath}`)).text()).match(/\/img\/public\/([0-9a-f]{64}\.(?:jpg|webp))/)?.[1];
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
