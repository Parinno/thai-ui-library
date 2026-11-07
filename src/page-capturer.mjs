// Captures one page at one viewport (#12 module 4), ported from scripts/capture-batch.mjs.
// load → consent pass → hide floating fixed elements → scroll-through → consent pass again
// → full-page screenshot (height capped) → visible DOM text, plus the page-width's outcome:
//   ok        nothing went wrong
//   degraded  captured, but consent not cleared, height capped or images missing
//   blocked   HTTP 403/429 or a captcha / bot-check page; nothing captured
//   error     any other HTTP error; nothing captured (thrown errors are also `error`, see run-orchestrator)

const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
export const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, userAgent: DESKTOP_UA },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: MOBILE_UA },
};
export const THAI = { locale: 'th-TH', timezoneId: 'Asia/Bangkok', extraHTTPHeaders: { 'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8' } };
const MAX_SHOT_CSS_HEIGHT = { desktop: 30000, mobile: 15000 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// In-page helpers, installed on every page before its scripts run. Proven in Capture 20 (#4).
const PAGE_HELPERS = () => {
  const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && r.width > 4 && r.height > 4; };
  function* walk(root) { for (const el of root.querySelectorAll('*')) { yield el; if (el.shadowRoot) yield* walk(el.shadowRoot); } }
  const COOKIE = /cookie|คุกกี้|pdpa|ความเป็นส่วนตัว|privacy|ยินยอม|consent/i;
  const APP = /download|ดาวน์โหลด|app ?store|google ?play|เปิดแอป|open (in )?app|ติดตั้ง/i;
  const CHAT = /line\.me|lin\.ee|messenger|livechat|zendesk|zopim|tawk|chatwoot|intercom|freshchat|botnoi|zwiz|chat/i;
  window.__capture = {
    // visible top-level fixed elements, each with a guessed kind
    overlays() {
      const vw = innerWidth, vh = innerHeight, out = [];
      for (const el of walk(document)) {
        if (getComputedStyle(el).position !== 'fixed' || !vis(el)) continue;
        let p = el.parentElement, nested = false;
        while (p) { if (getComputedStyle(p).position === 'fixed') { nested = true; break; } p = p.parentElement; }
        if (nested) continue;
        const r = el.getBoundingClientRect();
        const text = (el.innerText || '').slice(0, 400);
        const sig = el.id + ' ' + el.className + ' ' + (el.innerHTML || '').slice(0, 3000);
        const areaFrac = (Math.min(r.right, vw) - Math.max(r.left, 0)) * (Math.min(r.bottom, vh) - Math.max(r.top, 0)) / (vw * vh);
        let kind = 'other';
        if (COOKIE.test(text) || /cookie|consent|pdpa|onetrust|cybot|cky-|cwc-/i.test(el.id + ' ' + el.className)) kind = 'consent';
        else if (r.top <= 2 && r.height < 220 && r.width > vw * 0.8) kind = 'header';
        else if (CHAT.test(sig) && areaFrac < 0.15) kind = 'chat';
        else if (APP.test(text) && areaFrac < 0.4) kind = 'appbanner';
        else if (areaFrac > 0.25) kind = 'modal';
        else if (r.bottom >= vh - 2 && r.width > vw * 0.8) kind = 'bottombar';
        else if (areaFrac < 0.03) kind = 'floating';
        out.push({ kind, el });
      }
      return out;
    },
    consentCount() { return this.overlays().filter((o) => o.kind === 'consent').length; },
    // clicks short buttons whose text matches, only inside an overlay (or a consent container)
    clickByText(re, scope) {
      const vh = innerHeight, clicks = [];
      for (const el of walk(document)) {
        if (!el.matches('button, a, [role=button], input[type=button], input[type=submit], span, div')) continue;
        const t = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim();
        if (!t || t.length > 40 || !re.test(t) || !vis(el)) continue;
        if (el.matches('span, div') && el.querySelector('button, a')) continue;
        if (el.tagName === 'A') { const h = el.getAttribute('href') || ''; if (h && !/^(#|javascript:)/.test(h)) continue; }
        let p = el, ok = false;
        while (p && p !== document.body) {
          const cs = getComputedStyle(p);
          if (cs.position === 'fixed' || p.getAttribute?.('role') === 'dialog' || p.getAttribute?.('aria-modal') === 'true') { ok = true; break; }
          if (scope === 'consent' && COOKIE.test((p.innerText || '').slice(0, 2000)) && p.getBoundingClientRect().height < vh) { ok = true; break; }
          p = p.parentElement || p.getRootNode()?.host;
        }
        if (!ok) continue;
        el.click(); clicks.push(t);
        if (clicks.length >= 3) break;
      }
      return clicks;
    },
    // icon-only close buttons inside consent banners and other overlays
    clickCloseIcons() {
      const clicks = [];
      for (const o of this.overlays()) {
        if (!['consent', 'modal', 'appbanner', 'other', 'bottombar'].includes(o.kind)) continue;
        const candidates = o.el.querySelectorAll('[aria-label*="close" i], [aria-label*="ปิด"], [class*="close" i], [id*="close" i], [class*="dismiss" i], button.btn-close');
        for (const c of candidates) { if (vis(c)) { c.click(); clicks.push(o.kind); break; } }
      }
      return clicks;
    },
    // hides floating fixed elements, never the header or one holding more than half the page text
    hideFixed() {
      let hidden = 0; const bodyText = (document.body.innerText || '').length;
      for (const o of this.overlays()) {
        if (o.kind === 'header') continue;
        if ((o.el.innerText || '').length > bodyText * 0.5) continue;
        o.el.style.setProperty('display', 'none', 'important'); hidden++;
      }
      // modals often lock scroll; unlock so the full-page height is real
      for (const el of [document.documentElement, document.body]) {
        el.style.setProperty('overflow', 'visible', 'important');
        if (getComputedStyle(el).position === 'fixed') el.style.setProperty('position', 'static', 'important');
      }
      return hidden;
    },
    // rendered images that have no picture (never loaded, or failed)
    missingImages() {
      let missing = 0;
      for (const img of document.images) {
        const r = img.getBoundingClientRect();
        if (r.width < 8 || r.height < 8 || getComputedStyle(img).visibility === 'hidden') continue;
        if (!img.complete || img.naturalWidth === 0) missing++;
      }
      return missing;
    },
    // A challenge page shows in the title, or is a nearly empty page made of the challenge text.
    // A normal page that only mentions "captcha" somewhere in its content is not blocked.
    blockText() {
      const challenge = /just a moment|attention required|access denied|request blocked|captcha|verify you are human|incapsula|not available in your (country|region)/i;
      const bodyText = (document.body ? document.body.innerText : '').trim();
      const text = bodyText.length < 300 ? document.title + ' ' + bodyText : document.title;
      const match = challenge.exec(text);
      return match ? match[0].toLowerCase() : null;
    },
  };
};

const CMP_SELECTORS = [
  '#onetrust-accept-btn-handler', '#accept-recommended-btn-handler',
  '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll', '#CybotCookiebotDialogBodyButtonAccept',
  '.cky-btn-accept', '#cookiescript_accept', '.cc-allow', '.cc-dismiss', '#truste-consent-button',
  '#didomi-notice-agree-button', '.osano-cm-accept-all', '#hs-eu-confirmation-button',
  '[data-cookiefirst-action="accept"]', '.cwc-sdk-accept-all', '#cwc-accept-all', '.cwc-accept-all-button',
  '#pdpa-accept', '.pdpa-accept', '[data-testid="uc-accept-all-button"]',
];
const ACCEPT_RE = /^(ยอมรับ(ทั้งหมด)?|ยอมรับคุกกี้(ทั้งหมด)?|ยอมรับและปิด|ยินยอม(ทั้งหมด)?|ตกลง|ตกลงและปิด|รับทราบ|อนุญาต(ทั้งหมด|คุกกี้ทั้งหมด)?|accept( all)?( cookies)?|accept & close|allow( all)?( cookies)?|i agree|agree|got it|ok(ay)?|understood)$/i;
const CLOSE_RE = /^(ปิด|ปิดหน้าต่าง|close|×|✕|✖|x|ข้าม|ข้ามไป|skip|ไม่ใช่ตอนนี้|not now|later|ไว้ทีหลัง|ภายหลัง|ไม่สนใจ|no,? thanks)$/i;
const BLOCKED_STATUSES = [403, 429];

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

// Configured selectors → CMP selectors → accept-text buttons → close-text buttons → close icons → Escape.
// Returns how many consent banners are still showing.
async function consentPass(page, stepWaitMs, configuredSelectors, degraded) {
  const step = async (fn) => { await fn().catch(() => {}); await sleep(stepWaitMs); };
  await clickConsentSelectors(page, configuredSelectors, degraded);
  await step(async () => {
    for (const selector of CMP_SELECTORS) {
      const button = page.locator(selector).first();
      if (await button.isVisible().catch(() => false)) await button.click({ timeout: 2000 }).catch(() => {});
    }
  });
  await step(() => page.evaluate((source) => __capture.clickByText(new RegExp(source, 'i'), 'consent'), ACCEPT_RE.source));
  await step(() => page.evaluate((source) => __capture.clickByText(new RegExp(source, 'i'), 'overlay'), CLOSE_RE.source));
  await step(() => page.evaluate(() => __capture.clickCloseIcons()));
  await step(() => page.keyboard.press('Escape'));
  return page.evaluate(() => __capture.consentCount());
}

export async function settle(page, settleMs) {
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
// returns { url, finalUrl, status, viewport, outcome, reasons, and when not blocked/error:
//           scale, cssHeight, image (PNG Buffer), textBoxes }
export async function capturePage(browser, url, viewport, { settleMs = 2500, overrides = {} } = {}) {
  const { consentSelectors = [], hideFixed = [], scrollContainer } = overrides;
  const context = await browser.newContext({ ...VIEWPORTS[viewport], ...THAI });
  await context.addInitScript(PAGE_HELPERS);
  try {
    const page = await context.newPage();
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    const status = response ? response.status() : null;
    const result = { url, finalUrl: page.url(), status, viewport };
    if (BLOCKED_STATUSES.includes(status)) return { ...result, outcome: 'blocked', reasons: [`HTTP ${status}`] };
    if (status >= 400) return { ...result, outcome: 'error', reasons: [`HTTP ${status}`] };

    await settle(page, settleMs);
    const blockText = await page.evaluate(() => __capture.blockText());
    if (blockText) return { ...result, outcome: 'blocked', reasons: [`captcha page: "${blockText}"`] };

    await checkSelectors(page, 'consentSelectors', consentSelectors);
    await checkSelectors(page, 'hideFixed', hideFixed);
    const stepWaitMs = Math.min(settleMs, 700);
    const configProblems = [];
    const consentLeft = await consentPass(page, stepWaitMs, consentSelectors, configProblems);
    await hideElements(page, hideFixed);
    await page.evaluate(() => __capture.hideFixed());
    await scrollThrough(page, settleMs, scrollContainer);
    const consentLeftAfterScroll = await consentPass(page, stepWaitMs, consentSelectors, configProblems);
    const missingImages = await page.evaluate(() => __capture.missingImages());

    const fullHeight = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0));
    const cssHeight = Math.min(fullHeight, MAX_SHOT_CSS_HEIGHT[viewport]);
    const image = await page.screenshot({
      type: 'png',
      fullPage: true,
      clip: { x: 0, y: 0, width: VIEWPORTS[viewport].viewport.width, height: cssHeight },
      timeout: 60000,
    });
    const textBoxes = await page.evaluate(visibleTextBoxes);

    const reasons = [...configProblems];
    if (consentLeft || consentLeftAfterScroll) reasons.push('consent not cleared');
    if (fullHeight > cssHeight) reasons.push(`height capped at ${cssHeight} px`);
    if (missingImages) reasons.push(`${missingImages} image${missingImages === 1 ? '' : 's'} missing`);
    return {
      ...result,
      finalUrl: page.url(),
      outcome: reasons.length ? 'degraded' : 'ok',
      reasons,
      scale: VIEWPORTS[viewport].deviceScaleFactor,
      cssHeight,
      image,
      textBoxes,
    };
  } finally {
    await context.close();
  }
}
