// Page capture for the launchd collector. Taken from scripts/capture-batch.mjs on main (a328eb6 +
// queue520) with the stealth retry removed: no webdriver masking, no AutomationControlled flag,
// no CAPTCHA or protection bypass. A blocked page is reported as blocked and left alone.
import fs from 'node:fs';
import path from 'node:path';

export const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, userAgent: DESKTOP_UA },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: MOBILE_UA },
};
const THAI = { locale: 'th-TH', timezoneId: 'Asia/Bangkok', extraHTTPHeaders: { 'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8' } };
export const DELAY_MS = 3000;
const MAX_SHOT_CSS_HEIGHT = { desktop: 30000, mobile: 15000 };

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const slug = (u) => new URL(u).hostname.replace(/^www\./, '');

// ---------- robots.txt ----------
export async function loadRobots(origin) {
  try {
    const res = await fetch(origin + '/robots.txt', { headers: { 'User-Agent': DESKTOP_UA }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return [];
    const lines = (await res.text()).split(/\r?\n/);
    const rules = []; let applies = false; let lastWasAgent = false;
    for (const raw of lines) {
      const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
      const [k, ...rest] = line.split(':'); const key = k.trim().toLowerCase(); const val = rest.join(':').trim();
      if (key === 'user-agent') { if (!lastWasAgent) applies = false; applies = applies || val === '*'; lastWasAgent = true; continue; }
      lastWasAgent = false;
      if (applies && (key === 'disallow' || key === 'allow') && val) rules.push({ allow: key === 'allow', val });
    }
    return rules;
  } catch { return []; }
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
const PAGE_HELPERS = () => {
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
    // page scrolls inside a container (e.g. Angular mat-sidenav-content): let it grow so fullPage sees it
    unwrapInnerScroller() {
      let best = null;
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (/(auto|scroll)/.test(cs.overflowY) && el.clientHeight >= innerHeight * 0.7 && el.scrollHeight > innerHeight * 1.5 && (!best || el.scrollHeight > best.scrollHeight)) best = el;
      }
      if (!best || document.documentElement.scrollHeight >= best.scrollHeight) return 0;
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
    page() {
      const txt = document.body ? document.body.innerText : '';
      const thai = (txt.match(/[฀-๿]/g) || []).length, latin = (txt.match(/[A-Za-z]/g) || []).length;
      // inner scroll container (page scrolls inside a div, so fullPage height is wrong)
      let innerScroller = 0;
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > innerHeight * 1.5 && el.clientHeight >= innerHeight * 0.7) { innerScroller = el.scrollHeight; break; }
      }
      return {
        title: document.title, lang: document.documentElement.lang, textLen: txt.length,
        thaiRatio: thai + latin ? +(thai / (thai + latin)).toFixed(2) : null,
        scrollHeight: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0),
        innerScroller,
        blockText: (/just a moment|attention required|access denied|request blocked|captcha|verify you are human|incapsula|forbidden|not available in your (country|region)/i.exec(document.title + ' ' + txt.slice(0, 3000)) || [null])[0],
        langPicker: /select (your )?(language|region|country)|เลือกภาษา/i.test(txt.slice(0, 4000)),
      };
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
    await sleep(700);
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
  await sleep(2500);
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
  await sleep(1000);
  return Date.now() - t0;
}

async function shot(page, file, cssHeight, maxH) {
  try {
    if (cssHeight > maxH) {
      const w = page.viewportSize().width;
      await page.screenshot({ path: file, type: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: w, height: maxH }, fullPage: true, timeout: 60000 });
      return 'clipped';
    }
    await page.screenshot({ path: file, type: 'jpeg', quality: 80, fullPage: true, timeout: 60000 });
    return 'ok';
  } catch (e) { return 'error: ' + e.message.split('\n')[0]; }
}
// ---------- one capture ----------
// opts: { defaults, collectLinks, shotsDir }
export async function capture(browser, url, vpName, pageKind, opts = {}) {
  const ctxOpts = opts.defaults ? { viewport: { width: 1440, height: 900 } } : { ...VIEWPORTS[vpName], ...THAI };
  const ctx = await browser.newContext(ctxOpts);
  await ctx.addInitScript(PAGE_HELPERS);
  const page = await ctx.newPage();
  const vendors = new Set();
  page.on('request', (r) => { const m = /onetrust|cookiebot|cookieyes|cookiewow|pdpa\.pro|cookie-script|usercentrics|didomi|trustarc|osano|line\.me|lin\.ee|zwiz|botnoi|zendesk|tawk|intercom|facebook\.com\/plugins|chatwoot|recaptcha|hcaptcha|challenges\.cloudflare/i.exec(r.url()); if (m) vendors.add(m[0].toLowerCase()); });
  const rec = { site: slug(url), url, viewport: opts.defaults ? 'probe-default' : vpName, pageKind };
  const t0 = Date.now();
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    rec.status = res ? res.status() : null;
    await settle(page);
    rec.finalUrl = page.url();
    Object.assign(rec, await page.evaluate(() => __cap.page()));
    rec.overlaysInitial = await page.evaluate(() => __cap.summary());
    if (opts.defaults) {
      await page.screenshot({ path: path.join(opts.shotsDir, `${rec.site}__probe.jpg`), type: 'jpeg', quality: 70 });
    } else {
      const base = path.join(opts.shotsDir, `${rec.site}__${pageKind}__${vpName}`);
      rec.popupLog = []; await removePopups(page, rec.popupLog);
      rec.imgNoScroll = await page.evaluate(() => __cap.images());
      const h0 = (await page.evaluate(() => __cap.page())).scrollHeight;
      rec.heightNoScroll = h0;
      const tNs = Date.now();
      rec.shotNoScroll = await shot(page, base + '__noscroll.jpg', h0, MAX_SHOT_CSS_HEIGHT[vpName]);
      rec.msShotNoScroll = Date.now() - tNs;
      rec.imgAfterNoScrollShot = await page.evaluate(() => __cap.images());
      rec.msScroll = await scrollThrough(page);
      // late popups (timers / scroll-triggered)
      rec.overlaysAfterScroll = (await page.evaluate(() => __cap.summary())).filter((o) => o.kind !== 'header');
      if (rec.overlaysAfterScroll.length) { rec.popupLog2 = []; await removePopups(page, rec.popupLog2); }
      rec.imgScrolled = await page.evaluate(() => __cap.images());
      rec.unwrappedInnerScroller = await page.evaluate(() => __cap.unwrapInnerScroller());
      if (rec.unwrappedInnerScroller) await sleep(1000);
      const p2 = await page.evaluate(() => __cap.page());
      rec.height = p2.scrollHeight; rec.innerScroller = p2.innerScroller;
      const tS = Date.now();
      rec.shot = await shot(page, base + '.jpg', rec.height, MAX_SHOT_CSS_HEIGHT[vpName]);
      rec.msShot = Date.now() - tS;
      if (opts.collectLinks) {
        rec.links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => ({ href: a.href, text: (a.innerText || a.title || '').trim().slice(0, 60) })));
      }
    }
  } catch (e) { rec.error = e.message.split('\n')[0]; }
  rec.vendors = [...vendors];
  rec.msTotal = Date.now() - t0;
  await ctx.close();
  return rec;
}

export function isBlocked(r) {
  return !!(r.error || (r.status && r.status >= 400) || r.blockText || (r.textLen !== undefined && r.textLen < 200));
}

// pick up to 2 secondary pages: one fund/product, one account/pricing landing
export function pickSecondary(home, links, rules) {
  const host = new URL(home).hostname.replace(/^www\./, '');
  const buckets = [
    { kind: 'fund', re: /กองทุน|fund|product|ผลิตภัณฑ์|หุ้น|stock|ssf|rmf|thaiesg|market|ตลาด/i },
    { kind: 'account', re: /เปิดบัญชี|open.?account|account|pricing|ค่าธรรมเนียม|fee|สมัคร|เริ่มลงทุน|get.?started|about|เกี่ยวกับ/i },
  ];
  const seen = new Set([home.replace(/\/$/, '')]); const picks = [];
  const cand = links.filter((l) => { try { const u = new URL(l.href); return /^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, '') === host && !/login|signin|sign-in|register|logout|\.pdf$|#/i.test(l.href); } catch { return false; } });
  for (const b of buckets) {
    const hit = cand.find((l) => !seen.has(l.href.replace(/\/$/, '')) && (b.re.test(l.text) || b.re.test(new URL(l.href).pathname)) && robotsAllows(rules, l.href));
    if (hit) { seen.add(hit.href.replace(/\/$/, '')); picks.push({ kind: b.kind, url: hit.href, text: hit.text }); }
  }
  return picks;
}

// Why a blocked desktop home failed. 'denied' means the site said no (auth, forbidden, rate limit,
// legal block, challenge or block page): never retried, never worked around. 'transient' means the
// network or server hiccupped and one more polite attempt is safe. 'thin' is a near-empty page.
const DENIED_STATUS = new Set([401, 403, 407, 429, 451]);
export function classifyBlock(r) {
  if (!isBlocked(r)) return null;
  if (r.blockText) return 'denied';
  if (r.status && DENIED_STATUS.has(r.status)) return 'denied';
  if (r.status && r.status >= 500) return 'transient';
  if (r.error) return /net::ERR_(NAME_NOT_RESOLVED|CERT|SSL|BLOCKED|ACCESS_DENIED)/.test(r.error) ? 'unreachable' : 'transient';
  if (r.status && r.status >= 400) return 'unreachable';
  return 'thin';
}

export function blockReason(r) {
  return r.error || r.blockText || (r.status >= 400 ? `HTTP ${r.status}` : `textLen ${r.textLen}`);
}
