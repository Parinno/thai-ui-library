// Captures one page at one viewport (#12 module 4), ported from scripts/capture-batch.mjs.
// Walking skeleton (#13): load → scroll-through → full-page screenshot → visible DOM text.
// Consent pass and hiding fixed elements come in a later ticket.

const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
export const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, userAgent: DESKTOP_UA },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: MOBILE_UA },
};
const THAI = { locale: 'th-TH', timezoneId: 'Asia/Bangkok', extraHTTPHeaders: { 'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8' } };
const MAX_SHOT_CSS_HEIGHT = { desktop: 30000, mobile: 15000 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function settle(page, settleMs) {
  await page.waitForLoadState('load', { timeout: 20000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await sleep(settleMs);
}

// Scrolls the window, or the site config's scrollContainer (#16) for app shells where only an inner element scrolls.
async function scrollThrough(page, settleMs, containerSelector) {
  const found = await page.evaluate(async (selector) => {
    const scroller = selector ? document.querySelector(selector) : null;
    if (selector && !scroller) return false;
    const viewHeight = scroller ? scroller.clientHeight : innerHeight;
    const scrollHeight = () => scroller ? scroller.scrollHeight : Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    const scrollTo = (y) => scroller ? scroller.scrollTo(0, y) : window.scrollTo(0, y);
    const step = Math.floor(viewHeight * 0.8);
    for (let i = 0, y = 0; i < 60; i++) {
      y += step; scrollTo(y);
      await new Promise((r) => setTimeout(r, 250));
      if (y + viewHeight >= scrollHeight() || y > 40000) break;
    }
    scrollTo(0);
    return true;
  }, containerSelector ?? null);
  if (!found) throw new Error(`site config scrollContainer: no element matches ${JSON.stringify(containerSelector)}`);
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await sleep(Math.min(settleMs, 1000));
}

// A selector typo in the site config fails the capture instead of silently matching nothing.
async function checkSelectors(page, key, selectors) {
  const invalid = await page.evaluate((list) => list.filter((selector) => {
    try { document.querySelector(selector); return false; } catch { return true; }
  }), selectors);
  if (invalid.length) throw new Error(`site config ${key}: invalid CSS selector ${invalid.map((s) => JSON.stringify(s)).join(', ')}`);
}

// Site config hideFixed (#16): hide these elements, on top of the automatic fixed-element rule.
async function hideElements(page, selectors) {
  if (!selectors.length) return;
  await page.addStyleTag({ content: `${selectors.join(',\n')} { display: none !important; }` });
}

// Site config consentSelectors (#16): click the first visible match of each selector.
// A click that fails is added to degraded, so a configured selector that never works is not silent.
async function clickConsentSelectors(page, selectors, degraded) {
  for (const selector of selectors) {
    const button = page.locator(selector).first();
    if (await button.isVisible().catch(() => false)) {
      try {
        await button.click({ timeout: 3000 });
      } catch (error) {
        const reason = `site config consentSelectors: click on ${JSON.stringify(selector)} failed: ${error.message.split('\n')[0]}`;
        if (!degraded.includes(reason)) degraded.push(reason);
      }
      await sleep(300);
    }
  }
}

// Visible text nodes with their box in page (CSS px) coordinates.
function visibleTextBoxes() {
  const boxes = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const parent = node.parentElement;
    if (!parent || parent.closest('script, style, noscript, template')) continue;
    const style = getComputedStyle(parent);
    if (style.visibility === 'hidden' || +style.opacity === 0) continue;
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    boxes.push({ text, top: rect.top + scrollY, bottom: rect.bottom + scrollY });
  }
  return boxes;
}

// overrides: the Website's site config (src/site-config.mjs); only the capture keys are used here.
// returns { url, finalUrl, status, viewport, scale, cssHeight, heightCapped, image (PNG Buffer), textBoxes, degraded }
// degraded: reasons the capture went ahead but may not look as configured
export async function capturePage(browser, url, viewport, { settleMs = 2500, overrides = {} } = {}) {
  const { consentSelectors = [], hideFixed = [], scrollContainer } = overrides;
  const context = await browser.newContext({ ...VIEWPORTS[viewport], ...THAI });
  const degraded = [];
  try {
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await settle(page, settleMs);
    await checkSelectors(page, 'consentSelectors', consentSelectors);
    await checkSelectors(page, 'hideFixed', hideFixed);
    await clickConsentSelectors(page, consentSelectors, degraded);
    await hideElements(page, hideFixed);
    await scrollThrough(page, settleMs, scrollContainer);
    await clickConsentSelectors(page, consentSelectors, degraded); // banners that appear on scroll
    const fullHeight = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0));
    const cssHeight = Math.min(fullHeight, MAX_SHOT_CSS_HEIGHT[viewport]);
    const image = await page.screenshot({
      type: 'png',
      fullPage: true,
      clip: { x: 0, y: 0, width: VIEWPORTS[viewport].viewport.width, height: cssHeight },
      timeout: 60000,
    });
    const textBoxes = await page.evaluate(visibleTextBoxes);
    return {
      url,
      finalUrl: page.url(),
      status: response ? response.status() : null,
      viewport,
      scale: VIEWPORTS[viewport].deviceScaleFactor,
      cssHeight,
      heightCapped: fullHeight > cssHeight,
      image,
      textBoxes,
      degraded,
    };
  } finally {
    await context.close();
  }
}
