// Page capture for the collector. Nothing here gets around a block: no webdriver masking, no AutomationControlled flag,
// no CAPTCHA or protection bypass. A blocked page is reported as blocked and left alone.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { isBlankMeasure, measureSection } from '../src/blank-section.mjs';
import { jpegSize, planTiles } from '../src/capture-ingest.mjs';

export const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, userAgent: DESKTOP_UA },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: MOBILE_UA },
};
const THAI = { locale: 'th-TH', timezoneId: 'Asia/Bangkok', extraHTTPHeaders: { 'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8' } };
// The collector's pauses, in ms, between requests and while a page settles. Production takes them as they are; a test sets
// COLLECTOR_PAUSE_SCALE below 1 (tests/support/fast-collector.mjs) to take a share of each. No wait for a page's own events
// (load, network idle) or any timeout is scaled.
export const pause = (ms) => ms * Number(process.env.COLLECTOR_PAUSE_SCALE ?? 1);
export const DELAY_MS = pause(3000);
const MAX_SHOT_CSS_HEIGHT = { desktop: 30000, mobile: 15000 };

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Words of a page that refuses us: a challenge, a block, a country limit. The page reads them in its own text, and in the
// text of each frame (a security check is often drawn in a frame while the document around it stays empty).
const BLOCK_WORDS = 'just a moment|attention required|access denied|request blocked|captcha|verify you are human|incapsula|forbidden|not available in your (country|region)';
const slug = (u) => new URL(u).hostname.replace(/^www\./, '');

// A stylesheet of the site itself that did not load as CSS: an error status, no connection, or a page where the CSS should be
// (a security check answers a stylesheet request with its own HTML). Without it the page is shot as bare HTML, so such a page
// is read as a refusal. A stylesheet from another host (fonts, widgets) failing leaves the page as it was.
const ownHost = (a, b) => { const x = a.replace(/^www\./, ''), y = b.replace(/^www\./, ''); return x === y || x.endsWith(`.${y}`) || y.endsWith(`.${x}`); };
// A stylesheet that answers 404 or 410 is missing, the site's own mistake, not a refusal: stylesheetMissing() says so and the
// page is shot while another own stylesheet loaded. See `settleStylesheets`.
export function stylesheetMissing(pageUrl, { url, status }) {
  return (status === 404 || status === 410) && isOwnStylesheet(pageUrl, url) ? `${url}: HTTP ${status}` : undefined;
}
const loadedCss = new WeakSet(); // records that had an own stylesheet load as CSS
function isOwnStylesheet(pageUrl, url) {
  try { return ownHost(new URL(url).hostname, new URL(pageUrl).hostname); } catch { return false; }
}
// Called once the page is read: a page where every own stylesheet was missing (none loaded) fails like any other.
export function settleStylesheets(rec) {
  if (!rec.cssFailed && rec.cssMissing?.length && !loadedCss.has(rec)) rec.cssFailed = rec.cssMissing[0];
}
export function stylesheetFailure(pageUrl, { url, status, contentType, error }) {
  let host; try { host = new URL(url).hostname; } catch { return undefined; }
  if (!ownHost(host, new URL(pageUrl).hostname)) return undefined;
  if (error) return error === 'net::ERR_ABORTED' ? undefined : `${url}: ${error}`;
  if (status >= 400) return `${url}: HTTP ${status}`;
  if (contentType && !/css/i.test(contentType)) return `${url}: ${contentType.split(';')[0].trim()}, not CSS`;
  return undefined;
}

// ---------- robots.txt ----------
// A robots.txt that cannot be read (5xx, timeout, no connection) closes the whole site: we do not know what it forbids.
// Any other error status means the site has no rules. The returned list carries `unavailable` with the reason and, when
// no answer came at all, `unansweredBy` with the host that gave none (a redirect may have led away from the origin).
export async function loadRobots(origin, timeoutMs = 10_000) {
  const closed = (why, unansweredBy) => Object.assign([{ allow: false, val: '/' }], { unavailable: why, unansweredBy });
  try {
    const res = await fetch(origin + '/robots.txt', { headers: { 'User-Agent': DESKTOP_UA }, signal: AbortSignal.timeout(timeoutMs) });
    if (res.status >= 500) return closed(`HTTP ${res.status}`);
    if (!res.ok) return [];
    const body = await res.text();
    // A security check served in place of robots.txt is no answer from the site: not "no rules".
    if (/^\s*<(!doctype|html)/i.test(body) && new RegExp(BLOCK_WORDS + '|security check|imperva', 'i').test(body)) return closed('security check page instead of robots.txt', new URL(origin).hostname);
    const lines = body.split(/\r?\n/);
    const rules = Object.assign([], { sitemaps: [] }); let applies = false; let lastWasAgent = false;
    for (const raw of lines) {
      const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
      const [k, ...rest] = line.split(':'); const key = k.trim().toLowerCase(); const val = rest.join(':').trim();
      if (key === 'sitemap') { if (val) rules.sitemaps.push(val); continue; }
      if (key === 'user-agent') { if (!lastWasAgent) applies = false; applies = applies || val === '*'; lastWasAgent = true; continue; }
      lastWasAgent = false;
      if (applies && (key === 'disallow' || key === 'allow') && val) rules.push({ allow: key === 'allow', val });
    }
    return rules;
  } catch (e) { return closed(e.name === 'TimeoutError' ? 'timed out' : e.cause?.code ?? e.message, e.cause?.hostname ?? new URL(origin).hostname); }
}
export function robotsAllows(rules, url) {
  const p = new URL(url).pathname + new URL(url).search;
  let best = null;
  for (const r of rules) {
    const re = new RegExp('^' + r.val.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
    if (re.test(p) && (!best || r.val.length > best.val.length)) best = r;
  }
  return !best || best.allow;
}

// ---------- in-page helpers (run in browser) ----------
const PAGE_HELPERS = (blockWords) => {
  const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && r.width > 4 && r.height > 4; };
  function* walk(root) { for (const el of root.querySelectorAll('*')) { yield el; if (el.shadowRoot) yield* walk(el.shadowRoot); } }
  const COOKIE = /cookie|คุกกี้|pdpa|ความเป็นส่วนตัว|privacy|ยินยอม|consent/i;
  const APP = /download|ดาวน์โหลด|app ?store|google ?play|เปิดแอป|open (in )?app|ติดตั้ง/i;
  const CHAT = /line\.me|lin\.ee|messenger|livechat|zendesk|zopim|tawk|chatwoot|intercom|freshchat|botnoi|zwiz|chat/i;
  window.__cap = {
    overlays() {
      const vw = innerWidth, vh = innerHeight, out = [];
      for (const el of walk(document)) {
        const cs = getComputedStyle(el);
        if (cs.position !== 'fixed') continue;
        if (!vis(el)) continue;
        // skip fixed elements inside another fixed element already counted
        let p = el.parentElement, nested = false;
        while (p) { if (getComputedStyle(p).position === 'fixed') { nested = true; break; } p = p.parentElement; }
        if (nested) continue;
        const r = el.getBoundingClientRect();
        // A menu parked beside the screen is no popup: pressing its close button blanked th.uptodown.com.
        if (r.right <= 0 || r.left >= vw) continue;
        const text = (el.innerText || '').slice(0, 400);
        const sig = (el.id + ' ' + el.className + ' ' + (el.innerHTML || '').slice(0, 3000));
        const areaFrac = (Math.min(r.right, vw) - Math.max(r.left, 0)) * (Math.min(r.bottom, vh) - Math.max(r.top, 0)) / (vw * vh);
        let kind = 'other';
        if (COOKIE.test(text) || /cookie|consent|pdpa|onetrust|cybot|cky-|cwc-/i.test(el.id + ' ' + el.className)) kind = 'consent';
        else if (r.top <= 2 && r.height < 220 && r.width > vw * 0.8) kind = 'header';
        else if (CHAT.test(sig) && areaFrac < 0.15) kind = 'chat';
        else if (APP.test(text) && areaFrac < 0.4) kind = 'appbanner';
        else if (areaFrac > 0.25) kind = 'modal';
        else if (r.bottom >= vh - 2 && r.width > vw * 0.8) kind = 'bottombar';
        else if (areaFrac < 0.03) kind = 'floating';
        out.push({ kind, areaFrac: +areaFrac.toFixed(3), text: text.replace(/\s+/g, ' ').slice(0, 80), el });
      }
      return out;
    },
    summary() { return this.overlays().map(({ el, ...o }) => o); },
    clickByText(re, scope) {
      const vw = innerWidth, vh = innerHeight; let clicks = [];
      for (const el of walk(document)) {
        if (!el.matches('button, a, [role=button], input[type=button], input[type=submit], span, div')) continue;
        const t = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim();
        if (!t || t.length > 40 || !re.test(t)) continue;
        if (!vis(el)) continue;
        if (el.matches('span, div') && el.querySelector('button, a')) continue;
        if (el.tagName === 'A') { const h = el.getAttribute('href') || ''; if (h && !/^(#|javascript:)/.test(h)) continue; }
        // must sit inside an overlay (fixed / dialog) or a consent container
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
    clickCloseIcons() {
      // icon-only close buttons inside large overlays (modals / dialogs)
      const clicks = [];
      for (const o of this.overlays()) {
        if (!['modal', 'appbanner', 'other', 'bottombar'].includes(o.kind)) continue;
        const cands = o.el.querySelectorAll('[aria-label*="close" i], [aria-label*="ปิด"], [class*="close" i], [id*="close" i], [class*="dismiss" i], button.btn-close');
        for (const c of cands) { if (vis(c)) { c.click(); clicks.push(o.kind); break; } }
      }
      return clicks;
    },
    hideFixed() {
      let n = 0; const bodyText = (document.body.innerText || '').length;
      for (const o of this.overlays()) {
        if (o.kind === 'header') continue;
        // an app shell (whole site inside a fixed container) is not a popup
        if ((o.el.innerText || '').length > bodyText * 0.5) continue;
        o.el.style.setProperty('display', 'none', 'important'); n++;
      }
      // modals often lock scroll; unlock so fullPage height is real
      for (const el of [document.documentElement, document.body]) {
        el.style.setProperty('overflow', 'visible', 'important');
        if (getComputedStyle(el).position === 'fixed') el.style.setProperty('position', 'static', 'important');
      }
      return n;
    },
    // page scrolls inside a container (e.g. Angular mat-sidenav-content): let it grow so fullPage sees it.
    // A slide-out menu is a tall scroller too, and growing one pushes the page down under blank space. So: only when
    // the document itself does not scroll, and only a scroller that is on screen.
    unwrapInnerScroller() {
      if (document.scrollingElement.scrollHeight > innerHeight * 1.3) return 0;
      const onScreen = (el) => {
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
        const r = el.getBoundingClientRect();
        const left = Math.max(r.left, 0), right = Math.min(r.right, innerWidth), top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight);
        if (right <= left || bottom <= top) return false;
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
        return !!hit && el.contains(hit);
      };
      let best = null;
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (/(auto|scroll)/.test(cs.overflowY) && el.clientHeight >= innerHeight * 0.7 && el.scrollHeight > innerHeight * 1.5 && (!best || el.scrollHeight > best.scrollHeight) && onScreen(el)) best = el;
      }
      if (!best) return 0;
      for (let el = best; el && el !== document.documentElement; el = el.parentElement) {
        el.style.setProperty('overflow', 'visible', 'important'); el.style.setProperty('height', 'auto', 'important');
        el.style.setProperty('max-height', 'none', 'important');
        if (getComputedStyle(el).position === 'fixed' || getComputedStyle(el).position === 'absolute') el.style.setProperty('position', 'relative', 'important');
      }
      return best.scrollHeight;
    },
    images() {
      const vh = innerHeight; let total = 0, loaded = 0, below = 0, belowLoaded = 0, lazyAttr = 0;
      for (const img of document.images) {
        const r = img.getBoundingClientRect(); if (r.width < 8 || r.height < 8) continue;
        total++; const ok = img.complete && img.naturalWidth > 0; if (ok) loaded++;
        const absTop = r.top + scrollY;
        if (absTop > vh) { below++; if (ok) belowLoaded++; }
        if (img.loading === 'lazy' || img.dataset.src || img.dataset.lazySrc || /lazy/.test(img.className)) lazyAttr++;
      }
      return { total, loaded, below, belowLoaded, lazyAttr };
    },
    // The large blocks of the page's own content, one word each: tag, classes without their serial parts, width in eighths.
    layout() {
      const out = new Set(), vw = innerWidth;
      const chrome = 'header, footer, nav, [role=navigation], [role=banner], [role=contentinfo], svg';
      const fixed = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return true; return false; };
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest(chrome)) continue;
        const r = el.getBoundingClientRect();
        if (r.width * r.height < vw * innerHeight * 0.01 || fixed(el)) continue;
        const classes = [...el.classList].map((c) => c.replace(/\d+/g, '#').replace(/[-_][a-z0-9]{5,}$/i, ''))
          .filter((c) => c.length < 40 && !/active|current|selected|open|show|post-|page-id/.test(c)).sort().slice(0, 4).join('.');
        out.add(`${el.tagName}.${classes}@${Math.round((r.width / vw) * 8)}`);
      }
      return [...out];
    },
    // What the site calls itself, for naming it later: its own declared names, read from the page as it is.
    siteNames() {
      const meta = (selector) => document.querySelector(selector)?.content?.trim().slice(0, 120) || null;
      const things = [];
      const walk = (node) => {
        if (Array.isArray(node)) return node.forEach(walk);
        if (!node || typeof node !== 'object') return;
        things.push(node);
        walk(node['@graph']);
      };
      for (const script of document.querySelectorAll('script[type="application/ld+json" i]')) {
        try { walk(JSON.parse(script.textContent)); } catch {}
      }
      const ofSite = things.find((node) => /^(Organization|Corporation|WebSite|LocalBusiness|EducationalOrganization|CollegeOrUniversity|GovernmentOrganization|NGO)$/.test([node['@type']].flat()[0] ?? '') && node.name);
      const words = (value) => [value].flat().filter((word) => typeof word === 'string' && word.trim()).map((word) => word.trim().slice(0, 120)).slice(0, 3);
      return {
        ogSiteName: meta('meta[property="og:site_name" i]'),
        applicationName: meta('meta[name="application-name" i]'),
        jsonLdName: ofSite ? words(ofSite.name)[0] ?? null : null,
        jsonLdAlternateName: ofSite ? words(ofSite.alternateName) : [],
      };
    },
    page() {
      const txt = document.body ? document.body.innerText : '';
      const thai = (txt.match(/[฀-๿]/g) || []).length, latin = (txt.match(/[A-Za-z]/g) || []).length;
      // inner scroll container (page scrolls inside a div, so fullPage height is wrong)
      let innerScroller = 0;
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > innerHeight * 1.5 && el.clientHeight >= innerHeight * 0.7) { innerScroller = el.scrollHeight; break; }
      }
      const meta = (selector) => document.querySelector(selector)?.content || '';
      return {
        siteNames: this.siteNames(),
        title: document.title, lang: document.documentElement.lang, textLen: txt.length,
        // read for the exclusion rule (src/category-rules.mjs), which runs again before any Screen is cut
        description: meta('meta[name="description" i]') || meta('meta[property="og:description" i]'),
        keywords: meta('meta[name="keywords" i]'),
        textSample: txt.replace(/\s+/g, ' ').slice(0, 6000),
        thaiRatio: thai + latin ? +(thai / (thai + latin)).toFixed(2) : null,
        scrollHeight: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0),
        innerScroller,
        blockText: (new RegExp(blockWords, 'i').exec(document.title + ' ' + txt.slice(0, 3000)) || [null])[0],
        asksForPassword: [...document.querySelectorAll('input[type=password]')].some(vis),
        linkCount: document.links.length,
        langPicker: /select (your )?(language|region|country)|เลือกภาษา/i.test(txt.slice(0, 4000)),
        loadError: this.loadError(),
      };
    },
    // The browser's own error page, or the screen a framework puts in place of the whole page when its scripts fail, which can
    // follow a 200. Next.js marks its built-in one on <html> (checked in versions 14 and 16); its pages router's has only its words.
    loadError() {
      if (location.protocol === 'chrome-error:') return 'browser error page';
      if (document.documentElement.id === '__next_error__') return 'Next.js error page';
      const txt = document.body ? document.body.innerText : '';
      if (txt.length < 400 && /application error: a client-side exception has occurred/i.test(txt)) return 'Next.js error page';
      return null;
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

async function removePopups(page, log) {
  const kinds = async () => (await page.evaluate(() => __cap.summary())).filter((o) => o.kind !== 'header');
  const step = async (name, fn) => {
    const before = await kinds();
    const fired = await fn().catch(() => null);
    await sleep(pause(700));
    const after = await kinds();
    log.push({ step: name, fired, before: before.map((o) => o.kind), after: after.map((o) => o.kind) });
  };
  await step('cmp-selectors', async () => {
    const hits = [];
    for (const sel of CMP_SELECTORS) {
      const loc = page.locator(sel).first();
      if (await loc.isVisible().catch(() => false)) { await loc.click({ timeout: 2000 }).catch(() => {}); hits.push(sel); }
    }
    return hits;
  });
  await step('text-accept', () => page.evaluate((src) => __cap.clickByText(new RegExp(src, 'i'), 'consent'), ACCEPT_RE.source));
  await step('text-close', () => page.evaluate((src) => __cap.clickByText(new RegExp(src, 'i'), 'overlay'), CLOSE_RE.source));
  await step('close-icons', () => page.evaluate(() => __cap.clickCloseIcons()));
  await step('escape', async () => { await page.keyboard.press('Escape'); return true; });
  await step('hide-fixed', () => page.evaluate(() => __cap.hideFixed()));
}

async function settle(page) {
  await page.waitForLoadState('load', { timeout: 20000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await sleep(pause(2500));
}

async function scrollThrough(page) {
  const t0 = Date.now();
  await page.evaluate(async () => {
    const step = Math.floor(innerHeight * 0.8);
    for (let i = 0, y = 0; i < 60; i++) {
      y += step; window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 250));
      const h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
      if (y + innerHeight >= h || y > 40000) break;
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await sleep(pause(1000));
  return Date.now() - t0;
}

async function shot(page, file, cssHeight, maxH) {
  try {
    if (cssHeight > maxH) {
      const w = page.viewportSize().width;
      await page.screenshot({ path: file, type: 'jpeg', quality: 85, clip: { x: 0, y: 0, width: w, height: maxH }, fullPage: true, timeout: 60000 });
      return 'clipped';
    }
    await page.screenshot({ path: file, type: 'jpeg', quality: 85, fullPage: true, timeout: 60000 });
    return 'ok';
  } catch (e) { return 'error: ' + e.message.split('\n')[0]; }
}
const PAGE_LINKS = () => [...document.querySelectorAll('a[href]')].map((a) => ({
  href: a.href,
  text: (a.innerText || a.title || '').trim().slice(0, 60),
  inNav: !!a.closest('header, nav, footer, [role=navigation], [role=banner], [role=contentinfo]'),
}));

// Where a page ended up. Two addresses with the same key are the same page to this collector.
export function addressKey(href) {
  const u = new URL(href);
  return u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/$/, '') + u.search;
}

// The Sections of a whole-page shot (the same tiles the data service cuts) that are blank.
async function readSections(file, viewport) {
  const bytes = fs.readFileSync(file);
  const { width, height } = jpegSize(bytes);
  const tiles = planTiles(height, viewport);
  const blank = [];
  for (const { tileIndex, top, height: tileHeight } of tiles) {
    const tile = await sharp(bytes, { limitInputPixels: false }).extract({ left: 0, top, width, height: tileHeight }).png().toBuffer();
    if (isBlankMeasure(await measureSection(tile))) blank.push(tileIndex);
  }
  return { sections: tiles.length, blank };
}

// Two pages share a layout when this share of the large blocks found on either is found on both.
export const SAME_LAYOUT_SHARE = 0.75;

const layoutOf = (blocks) => blocks.map((block) => createHash('sha1').update(block).digest('hex').slice(0, 8)).join(' ');

export function alikeLayout(layout, kept) {
  const blocks = new Set(layout.split(' ').filter(Boolean));
  return kept.some((other) => {
    const otherBlocks = other.split(' ').filter(Boolean);
    const shared = otherBlocks.filter((block) => blocks.has(block)).length;
    return shared / (blocks.size + otherBlocks.length - shared) >= SAME_LAYOUT_SHARE;
  });
}

// Longest one page may take at one size, from load to shot. A usual page takes 16 to 30 s.
export const PAGE_TIME_LIMIT_MS = 90_000;
const BLANK_RETRY_WAIT_MS = 5000;

// ---------- one capture ----------
// opts: { site, collectLinks, linksOnly, shotsDir, seen, layouts, emptyPage, timeLimitMs, warmUp, onContext }. onContext
// is called with the browser context this page opens in, so a caller can watch its own pages while others run. site is the name the shot is filed
// under (default: the address's host). linksOnly loads the page and reads its links; no shot is taken. seen holds the address
// keys this site already has at this size: a page that ends up on one of them is not shot. With layouts (those of the pages
// kept so far) a page that is blocked, has left its host, asks to sign in or looks like one of them is not shot either.
// emptyPage marks a page asked for because it is empty by design: 'not-found' or 'empty-cart'. warmUp is an address opened
// first, for a site that remembers the language asked for there in a cookie. enterCover is the site's robots.txt rules: a home
// page that is only a cover with an enter control is then read from the page behind it.
export async function capture(browser, url, vpName, pageKind, opts = {}) {
  const rec = { site: opts.site ?? slug(url), url, viewport: vpName, pageKind, ...(opts.emptyPage && { emptyPage: opts.emptyPage }) };
  const vendors = new Set();
  // Only a caller that gives a time limit has the whole capture bounded by it, opening and closing the context included.
  // Without one, the limit counts from the opened context and closing waits up to 10 seconds, as before deepening.
  const bounded = opts.timeLimitMs !== undefined;
  const t0 = Date.now();
  const limit = opts.timeLimitMs ?? PAGE_TIME_LIMIT_MS;
  let ctx;
  const opening = browser.newContext({ ...VIEWPORTS[vpName], ...THAI });
  // a context that opens after the limit passed is closed, not left behind
  let late = false;
  opening.then((opened) => { ctx = opened; if (late) opened.close().catch(() => {}); else opts.onContext?.(opened); }, () => {});
  let timer;
  const startTimer = () => new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`page time limit: ${limit / 1000}s`)), bounded ? Math.max(0, limit - (Date.now() - t0)) : limit); });
  let overTime;
  try {
    if (!bounded) await opening;
    overTime = startTimer();
    await Promise.race([opening, overTime]);
    await Promise.race([capturePage(ctx, url, vpName, pageKind, opts, rec, vendors), overTime]);
  } catch (e) { rec.error = e.message.split('\n')[0]; late = !ctx; }
  clearTimeout(timer);
  // a copy: work abandoned at the time limit may still write to rec until the context is gone
  const done = { ...rec, vendors: [...vendors], msTotal: Date.now() - t0 };
  const closeMs = bounded ? Math.min(10000, Math.max(0, limit - (Date.now() - t0))) : 10000;
  if (ctx) await waitAtMost(ctx.close().catch(() => {}), closeMs);
  return done;
}

// Waits for `work` for at most `ms`. The timer is cleared once work ends, so a finished wait does not hold the process open.
async function waitAtMost(work, ms) {
  let timer;
  await Promise.race([work, new Promise((done) => { timer = setTimeout(done, ms); })]);
  clearTimeout(timer);
}

async function capturePage(ctx, url, vpName, pageKind, opts, rec, vendors) {
  await ctx.addInitScript(PAGE_HELPERS, BLOCK_WORDS);
  const page = await ctx.newPage();
  page.on('response', (r) => {
    if (r.request().resourceType() !== 'stylesheet' || rec.cssFailed) return;
    const seen = { url: r.url(), status: r.status(), contentType: r.headers()['content-type'] };
    const missing = stylesheetMissing(url, seen);
    if (missing) { (rec.cssMissing ??= []).includes(missing) || rec.cssMissing.push(missing); return; }
    rec.cssFailed = stylesheetFailure(url, seen);
    if (!rec.cssFailed && isOwnStylesheet(url, seen.url)) loadedCss.add(rec);
  });
  page.on('requestfailed', (r) => {
    if (r.resourceType() !== 'stylesheet' || rec.cssFailed) return;
    rec.cssFailed = stylesheetFailure(url, { url: r.url(), error: r.failure()?.errorText });
  });
  page.on('request', (r) => { const m = /onetrust|cookiebot|cookieyes|cookiewow|pdpa\.pro|cookie-script|usercentrics|didomi|trustarc|osano|line\.me|lin\.ee|zwiz|botnoi|zendesk|tawk|intercom|facebook\.com\/plugins|chatwoot|recaptcha|hcaptcha|challenges\.cloudflare/i.exec(r.url()); if (m) vendors.add(m[0].toLowerCase()); });
  if (opts.warmUp) await page.goto(opts.warmUp, { waitUntil: 'load', timeout: 45000 });
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  rec.status = res ? res.status() : null;
  // A page that sends the browser on, or reloads itself, after it has loaded destroys what was being read: start on
  // the page it lands on.
  for (let attempt = 0; ; attempt++) {
    try { return await readAndShoot(page, vpName, pageKind, opts, rec); } catch (e) {
      if (attempt >= 2 || !/context was destroyed|navigation/i.test(e.message)) throw e;
    }
  }
}

async function blockTextInFrames(page) {
  const re = new RegExp(BLOCK_WORDS, 'i');
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    const text = await frame.evaluate(() => document.title + ' ' + (document.body?.innerText ?? '').slice(0, 3000)).catch(() => '');
    const found = re.exec(text);
    if (found) return found[0];
  }
  return undefined;
}

async function readPage(page, rec) {
  Object.assign(rec, await page.evaluate(() => __cap.page()));
  rec.finalUrl = page.url();
  if (!rec.blockText) rec.blockText = await blockTextInFrames(page);
}

// ---------- cover pages ----------
// A cover page is a home page that is only a picture and a way in ("เข้าสู่เว็บไซต์", Enter). The real home page is behind it.
// The control's whole text must be one of these words; "เข้าสู่ระบบ" (sign in) is not one.
const ENTER_WORDS = /^(เข้าสู่|เข้า)\s*(หน้า)?\s*(เว็บไซต์|เว็บไซท์|เว็บ|หน้าหลัก)(\s*หลัก)?$|^(click (here )?to )?enter( the)?( web ?site| site)?$/i;
// Words of an age gate. One is never entered, whatever its button says.
const AGE_GATE = /อายุ|ผู้ใหญ่|\b(18|20)\s*\+|over\s*(18|20)|\bage\b|adults? only/i;

function isCover(rec, opts) {
  return !!opts.enterCover && rec.pageKind === 'home' && !opts.emptyPage && rec.textLen < 200 && rec.status < 400
    && !rec.blockText && !rec.loadError && !rec.asksForPassword && !NEVER_OPEN.test(rec.finalUrl)
    && !AGE_GATE.test(`${rec.title} ${rec.textSample}`);
}

// The control that enters the site, marked [data-cover-enter]: { text, href }, where href is '' for a button or a link with no address.
function findEnterControl(page) {
  return page.evaluate((source) => {
    const words = new RegExp(source, 'i');
    for (const el of document.querySelectorAll('a, button, [role=button], input[type=button], input[type=submit]')) {
      if (!el.checkVisibility()) continue;
      const text = (el.innerText || el.value || el.getAttribute('aria-label') || el.title || el.querySelector('img[alt]')?.alt || '').replace(/[\s>»›→]+/g, ' ').trim();
      if (!words.test(text)) continue;
      el.setAttribute('data-cover-enter', '');
      const raw = el.tagName === 'A' ? el.getAttribute('href') || '' : '';
      return { text, href: /^(#|javascript:)/i.test(raw.trim()) || !/^https?:/i.test(el.href ?? '') ? '' : el.href };
    }
    return null;
  }, ENTER_WORDS.source);
}

// Enters the site once: follows the control's link, or presses a control with no address. Stays on the site's host, under its
// robots.txt, never in a sign-in page, and waits DELAY_MS before it asks the site for another page. Returns whether the page
// changed; rec.cover says what happened.
async function enterCover(page, rec, rules) {
  rec.cover = { from: rec.finalUrl };
  const control = await findEnterControl(page);
  if (!control) { rec.cover.refused = 'no enter control'; return false; }
  rec.cover.control = control.text;
  if (AGE_GATE.test(control.text)) { rec.cover.refused = 'age gate'; return false; }
  const allowed = (href) => {
    try { return /^https?:$/.test(new URL(href).protocol) && slug(href) === slug(rec.url) && !NEVER_OPEN.test(href) && robotsAllows(rules, href); } catch { return false; }
  };
  if (control.href && !allowed(control.href)) { rec.cover.refused = `not allowed: ${control.href}`; return false; }
  await sleep(DELAY_MS);
  if (control.href) {
    const res = await page.goto(control.href, { waitUntil: 'domcontentloaded', timeout: 45000 });
    rec.status = res ? res.status() : null;
    return true;
  }
  // A press may lead anywhere, so the browser is not let load a page the checks above would refuse.
  await page.route('**/*', (route) => {
    const request = route.request();
    return request.isNavigationRequest() && request.frame() === page.mainFrame() && request.url() !== rec.cover.from && !allowed(request.url()) ? route.abort() : route.continue();
  });
  try {
    await page.locator('[data-cover-enter]').first().click({ timeout: 5000 });
    await page.waitForURL((url) => url.href !== rec.cover.from, { timeout: 10000, waitUntil: 'domcontentloaded' });
    // A refused navigation ends on the browser's error page, which is a change of address too.
    if (!allowed(page.url())) throw new Error('refused');
    return true;
  } catch { rec.cover.refused = 'the press led to no page we may open'; return false; }
}

async function readAndShoot(page, vpName, pageKind, opts, rec) {
  await settle(page);
  await readPage(page, rec);
  if (isCover(rec, opts) && await enterCover(page, rec, opts.enterCover)) {
    await settle(page);
    await readPage(page, rec);
  }
  rec.layout = layoutOf(await page.evaluate(() => __cap.layout()));
  rec.overlaysInitial = await page.evaluate(() => __cap.summary());
  settleStylesheets(rec);
  if (opts.linksOnly) {
    rec.links = await page.evaluate(PAGE_LINKS);
    return;
  }
  const skip = rec.cover?.refused ? 'blocked' : (whyNoShot(rec, opts) ?? (rec.cssFailed ? 'css-failed' : null));
  if (skip) {
    rec.shot = skip;
  } else {
    const file = path.join(opts.shotsDir, `${rec.site}__${pageKind}__${vpName}.jpg`);
    rec.popupLog = []; await removePopups(page, rec.popupLog);
    rec.imgNoScroll = await page.evaluate(() => __cap.images());
    rec.heightNoScroll = (await page.evaluate(() => __cap.page())).scrollHeight;
    rec.msScroll = await scrollThrough(page);
    // late popups (timers / scroll-triggered)
    rec.overlaysAfterScroll = (await page.evaluate(() => __cap.summary())).filter((o) => o.kind !== 'header');
    if (rec.overlaysAfterScroll.length) { rec.popupLog2 = []; await removePopups(page, rec.popupLog2); }
    rec.imgScrolled = await page.evaluate(() => __cap.images());
    rec.unwrappedInnerScroller = await page.evaluate(() => __cap.unwrapInnerScroller());
    if (rec.unwrappedInnerScroller) await sleep(pause(1000));
    const p2 = await page.evaluate(() => __cap.page());
    rec.height = p2.scrollHeight; rec.innerScroller = p2.innerScroller;
    const tS = Date.now();
    rec.shot = await shot(page, file, rec.height, MAX_SHOT_CSS_HEIGHT[vpName]);
    if (['ok', 'clipped'].includes(rec.shot)) {
      let read = await readSections(file, vpName);
      if (read.blank.length) {
        rec.retriedBlank = true;
        await sleep(pause(BLANK_RETRY_WAIT_MS));
        rec.shot = await shot(page, file, rec.height, MAX_SHOT_CSS_HEIGHT[vpName]);
        if (['ok', 'clipped'].includes(rec.shot)) read = await readSections(file, vpName);
      }
      rec.blankSections = read.blank;
      // A shot with some blank Sections is kept: the data service leaves those out of the library one by one.
      if (read.blank.length === read.sections) { rec.shot = 'blank'; fs.rmSync(file, { force: true }); }
    }
    // Read again after the last shot: a script that fails while the page is scrolled or shot leaves the error screen in
    // place of a page that read well before.
    if (['ok', 'clipped'].includes(rec.shot)) {
      rec.loadError = await page.evaluate(() => __cap.loadError());
      if (rec.loadError) { rec.shot = 'load-error'; fs.rmSync(file, { force: true }); }
    }
    // A stylesheet can fail late too, while the page is scrolled (one loaded on demand).
    if (['ok', 'clipped'].includes(rec.shot) && rec.cssFailed) { rec.shot = 'css-failed'; fs.rmSync(file, { force: true }); }
    rec.msShot = Date.now() - tS;
  }
  if (opts.collectLinks) rec.links = await page.evaluate(PAGE_LINKS);
}

function whyNoShot(rec, { seen, layouts }) {
  if (seen?.has(addressKey(rec.finalUrl))) return 'duplicate';
  if (!layouts) return null;
  if (isBlocked(rec)) return 'blocked';
  if (slug(rec.finalUrl) !== slug(rec.url)) return 'off-site';
  if (NEVER_OPEN.test(rec.finalUrl)) return 'sign-in';
  return alikeLayout(rec.layout, layouts) ? 'same-layout' : null;
}

// A not-found page answers 404 or 410 by design: asked for as one, that status is not a block. A designed empty page may
// say very little, but it leads somewhere; a server's bare error text has no link.
export function isBlocked(r) {
  const designed = r.emptyPage === 'not-found' && [404, 410].includes(r.status);
  const thin = r.emptyPage ? r.linkCount === 0 : r.textLen !== undefined && r.textLen < 200;
  return !!(r.error || (r.status >= 400 && !designed) || r.blockText || r.cssFailed || r.loadError || thin);
}

// The page kinds taken after the home page, most useful first. 'fund' and 'account' keep their old names:
// they are the kinds in the Screens already captured. A site gets at most one page per kind.
const PRODUCT_PAGE = /\/(funds?|products?|services?|loans?|cards?|insurance|item|กองทุน|ผลิตภัณฑ์|สินเชื่อ|บัตร|ประกัน)\/[^/?#]{3,}/i;
const ARTICLE_PAGE = /\/(news|newsroom|press|blogs?|articles?|insights?|knowledge|ข่าว|บทความ|ความรู้)\/[^/?#]{4,}/i;
// re: words that mark the kind, in the link text or path. onlyPages: the path must look like one page of that kind.
// notPages: a path like that belongs to the detail kind instead.
const KIND_RULES = {
  fund: { re: /กองทุน|ผลิตภัณฑ์|สินค้า|บริการ|หุ้น|ตลาด|สินเชื่อ|บัตร|ประกัน|ลงทุน|\b(funds?|products?|services?|stocks?|ssf|rmf|thaiesg|markets?|loans?|cards?|insurance|investments?|shop|catalog)\b/i, notPages: PRODUCT_PAGE },
  product: { re: /./, onlyPages: PRODUCT_PAGE },
  pricing: { re: /ค่าธรรมเนียม|ค่าบริการ|อัตราดอกเบี้ย|อัตราค่า|แพ็กเกจ|แพ็คเกจ|\b(pricing|fees?|rates?|plans?|packages?)\b/i },
  account: { re: /เปิดบัญชี|สมัครสมาชิก|สมัครใช้|สมัครบัตร|สมัครสินเชื่อ|เริ่มลงทุน|เริ่มต้นใช้งาน|\b(open[- ]?account|get[- ]?started|apply|join|start[- ]?investing)\b/i },
  faq: { re: /คำถามที่พบบ่อย|ศูนย์ช่วยเหลือ|ช่วยเหลือ|วิธีใช้|\b(faqs?|help|help[- ]?center|support|how[- ]?it[- ]?works)\b/i },
  contact: { re: /ติดต่อ|สาขา|\b(contact|contact[- ]?us|branches|locations?)\b/i },
  news: { re: /ข่าว|ประชาสัมพันธ์|กิจกรรม|บทความ|\b(news|newsroom|press|blogs?|articles?|insights?|knowledge|updates)\b/i, notPages: ARTICLE_PAGE },
  article: { re: /./, onlyPages: ARTICLE_PAGE },
  about: { re: /เกี่ยวกับ|เรื่องของเรา|ข้อมูลบริษัท|\b(about|about[- ]?us|company|who[- ]?we[- ]?are|our[- ]?story)\b/i },
  careers: { re: /ร่วมงานกับเรา|สมัครงาน|ร่วมงาน|ตำแหน่งงาน|\b(careers?|jobs?|join[- ]?us|recruit\w*)\b/i },
  promotions: { re: /โปรโมชัน|โปรโมชั่น|ส่วนลด|สิทธิพิเศษ|ข้อเสนอ|แคมเปญ|\b(promotions?|promo|offers?|deals?|campaigns?|privileges?|rewards?)\b/i },
};
export const SECONDARY_KINDS = Object.keys(KIND_RULES);
export const ALL_KINDS = ['home', ...SECONDARY_KINDS];
export const NEVER_OPEN = /login|log-in|signin|sign-in|register|logout|\.pdf$|#|เข้าสู่ระบบ|ออกจากระบบ/i;
// Legal pages and listings of one author or tag are not any of the kinds above, even when their words match.
export const NOT_A_KIND = /cookie|privacy|policy|terms|pdpa|นโยบาย|ข้อกำหนด|เงื่อนไข|คุกกี้|\/(author|tags?)\//i;

// Without www., because a site captured on one of its two addresses may be backfilled from the other.
const pageKey = (href) => { const u = new URL(href); return u.origin.replace('://www.', '://') + u.pathname.replace(/\/$/, ''); };

// How well a link fits a kind: 0 = not at all. Header, nav and footer links beat body links; link text beats path.
function kindScore(rule, link) {
  const { pathname } = new URL(link.href);
  if (rule.onlyPages && !rule.onlyPages.test(pathname)) return 0;
  if (rule.notPages?.test(pathname)) return 0;
  const textHit = rule.re.test(link.text);
  if (!textHit && !rule.re.test(pathname)) return 0;
  return 1 + (textHit ? 1 : 0) + (link.inNav ? 2 : 0);
}

// Picks one page per kind from the links on the home page. `have` is { kind: url } for pages already
// captured: those kinds are skipped and those URLs are never picked again.
// Same host only, robots.txt respected, no sign-in or PDF links.
export function pickPages(home, links, rules, have = {}) {
  const host = new URL(home).hostname.replace(/^www\./, '');
  const taken = new Set([pageKey(home), ...Object.values(have).map(pageKey)]);
  const candidates = links.filter((l) => {
    try {
      const u = new URL(l.href);
      return /^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, '') === host && !NEVER_OPEN.test(l.href) && !NEVER_OPEN.test(l.text) && !NOT_A_KIND.test(l.href) && !NOT_A_KIND.test(l.text) && robotsAllows(rules, l.href);
    } catch { return false; }
  });
  const picks = [];
  for (const kind of SECONDARY_KINDS) {
    if (have[kind]) continue;
    const rule = KIND_RULES[kind];
    let best = null;
    for (const link of candidates) {
      if (taken.has(pageKey(link.href))) continue;
      const score = kindScore(rule, link);
      if (score > (best?.score ?? 0)) best = { link, score };
    }
    if (best) { taken.add(pageKey(best.link.href)); picks.push({ kind, url: best.link.href, text: best.link.text }); }
  }
  return picks;
}

// Why a blocked desktop home failed. 'denied' means the site said no (auth, forbidden, rate limit,
// legal block, challenge or block page): never retried, never worked around. 'transient' means the
// network, server or the page's own scripts hiccupped (a load error) and one more polite attempt is safe. 'thin' is a
// near-empty page.
const DENIED_STATUS = new Set([401, 403, 407, 429, 451]);
export function classifyBlock(r) {
  if (!isBlocked(r)) return null;
  if (r.blockText || r.cssFailed) return 'denied';
  if (r.status && DENIED_STATUS.has(r.status)) return 'denied';
  if (r.status && r.status >= 500) return 'transient';
  if (r.error) return /net::ERR_(NAME_NOT_RESOLVED|CERT|SSL|BLOCKED|ACCESS_DENIED)/.test(r.error) ? 'unreachable' : 'transient';
  if (r.status && r.status >= 400) return 'unreachable';
  if (r.loadError) return 'transient';
  return 'thin';
}

export function blockReason(r) {
  return r.error || r.blockText || (r.cssFailed && `stylesheet ${r.cssFailed}`) || (r.status >= 400 ? `HTTP ${r.status}` : r.loadError || `textLen ${r.textLen}`);
}
