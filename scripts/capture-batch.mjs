// Batch capture for thai-ui-library daily corpus growth.
// Promoted from prototypes/capture-20/capture.mjs — queue-driven, $0 (no LLM tagging).
// Safe to run unattended: hard cap 50 sites, refuses to start under MIN_FREE_GB, one run at a
// time (lock), never re-takes a host it already captured (ledger), quarantines a host after 3 hard fails.
// Env:
//   CAPTURE_OUT        output root (default: ~/thai-ui-library-data/captures/YYYY-MM-DD Bangkok)
//   QUEUE_FILE         seed queue (default: <repo>/data/seed/queue.jsonl)
//   LIMIT              max sites this run (default 50, clamped to 1..50)
//   ONLY               comma substrings to filter; matching hosts are re-captured even if already done
//   BLOCKLIST          blocklist domains file (default: <repo>/data/blocklist.txt)
//   QUARANTINE         quarantine domains file (default: <repo>/data/quarantine.txt)
//   CAPTURE_STATE_DIR  lock + ledger + fail counts (default: ~/thai-ui-library-data/state)
//   MIN_FREE_GB        refuse to start / stop between sites below this free disk (default 20)
//   PLAYWRIGHT_DIR     folder with node_modules/playwright (default: ~/thai-ui-library-data/tooling)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_QUEUE = path.join(REPO_ROOT, 'data/seed/queue.jsonl');
const DEFAULT_BLOCKLIST = path.join(REPO_ROOT, 'data/blocklist.txt');
const DEFAULT_QUARANTINE = path.join(REPO_ROOT, 'data/quarantine.txt');
const DATA_ROOT = path.join(os.homedir(), 'thai-ui-library-data');

const MAX_SITES_PER_RUN = 50;
const HARD_FAILS_BEFORE_QUARANTINE = 3;

function todayStamp() {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  const bkk = new Date(d.getTime() + 7 * 3600 * 1000);
  return `${bkk.getUTCFullYear()}-${z(bkk.getUTCMonth() + 1)}-${z(bkk.getUTCDate())}`;
}

const TODAY = todayStamp();
const OUT = process.env.CAPTURE_OUT || path.join(DATA_ROOT, 'captures', TODAY);
const STATE_DIR = process.env.CAPTURE_STATE_DIR || path.join(DATA_ROOT, 'state');
const LOCK_FILE = path.join(STATE_DIR, 'capture-batch.lock');
const LEDGER_FILE = path.join(STATE_DIR, 'captured-hosts.json');
const FAILS_FILE = path.join(STATE_DIR, 'hard-fails.json');
const MIN_FREE_GB = Number(process.env.MIN_FREE_GB || 20);
const PLAYWRIGHT_DIR = process.env.PLAYWRIGHT_DIR || path.join(DATA_ROOT, 'tooling');

// ---------- guards ----------
function freeGb(dir) {
  // the data root may not exist yet; measure the nearest existing ancestor (same volume)
  let d = dir;
  while (!fs.existsSync(d)) d = path.dirname(d);
  const s = fs.statfsSync(d);
  return (s.bavail * s.bsize) / 1024 ** 3;
}

function hasEnoughDisk() {
  const gb = freeGb(DATA_ROOT);
  if (gb >= MIN_FREE_GB) return true;
  console.error(`[capture-batch] free disk ${gb.toFixed(1)} GB < ${MIN_FREE_GB} GB on ${DATA_ROOT}`);
  return false;
}

function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// Single-flight: the lock holds the owner's pid. A lock left by a dead process is taken over.
function acquireLock() {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(LOCK_FILE, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), out: OUT }));
      fs.closeSync(fd);
      const release = () => { try { if (JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')).pid === process.pid) fs.unlinkSync(LOCK_FILE); } catch {} };
      process.on('exit', release);
      for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(130));
      return true;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let holder = null;
      try { holder = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')); } catch {}
      if (holder && isAlive(holder.pid)) {
        console.error(`[capture-batch] another run holds ${LOCK_FILE} (pid ${holder.pid}, since ${holder.startedAt})`);
        return false;
      }
      console.warn(`[capture-batch] removing stale lock ${LOCK_FILE}`, holder || '(unreadable)');
      fs.rmSync(LOCK_FILE, { force: true });
    }
  }
  return false;
}

// ---------- persistent state ----------
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

// write-then-rename so a crash never leaves half a JSON file
function writeJson(file, value) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1));
  fs.renameSync(tmp, file);
}

function loadDomainList(file) {
  if (!fs.existsSync(file)) return new Set();
  return new Set(
    fs.readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*$/, '').trim().toLowerCase())
      .filter(Boolean),
  );
}

function inDomainList(list, host) {
  return [...list].some((b) => host === b || host.endsWith('.' + b));
}

function recordHardFail(host, reason) {
  const fails = readJson(FAILS_FILE, {});
  const entry = fails[host] || { count: 0, reasons: [] };
  entry.count += 1;
  entry.reasons = [...entry.reasons, `${TODAY}: ${reason}`].slice(-HARD_FAILS_BEFORE_QUARANTINE);
  fails[host] = entry;
  writeJson(FAILS_FILE, fails);
  if (entry.count >= HARD_FAILS_BEFORE_QUARANTINE && !loadDomainList(QUARANTINE_FILE).has(host)) {
    if (!fs.existsSync(QUARANTINE_FILE)) fs.writeFileSync(QUARANTINE_FILE, '');
    fs.appendFileSync(QUARANTINE_FILE, `${host} # ${TODAY} after ${entry.count} hard fails: ${reason}\n`);
    console.log(`  quarantined ${host}`);
  }
  return entry.count;
}

function hostOf(u) {
  try {
    return new URL(u).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

// Walk the queue in order and take the first `limit` hosts that are not blocked, quarantined,
// already captured (ledger, any day) or already finished today. The ledger is the cursor:
// it survives queue rewrites and re-orders because it is keyed by host, not line number.
function selectSites(file, limit, only, skip) {
  if (!fs.existsSync(file)) {
    console.error('queue missing:', file);
    process.exit(1);
  }
  const onlyParts = (only || '').split(',').map((s) => s.trim()).filter(Boolean);
  const out = [];
  const seen = new Set();
  const skipped = { blocked: 0, quarantined: 0, captured: 0, doneToday: 0 };
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    let url = t;
    try {
      const j = JSON.parse(t);
      url = j.url || j.home || j.origin || t;
    } catch {}
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/\//, '');
    const host = hostOf(url);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    if (inDomainList(skip.blocklist, host)) { skipped.blocked++; continue; }
    if (inDomainList(skip.quarantine, host)) { skipped.quarantined++; continue; }
    if (onlyParts.length) {
      if (!onlyParts.some((p) => url.includes(p) || host.includes(p))) continue;
    } else {
      if (skip.ledger[host]) { skipped.captured++; continue; }
      if (skip.doneToday.has(host)) { skipped.doneToday++; continue; }
    }
    out.push(url);
    if (out.length >= limit) break;
  }
  return { sites: out, skipped };
}

const requestedLimit = parseInt(process.env.LIMIT || String(MAX_SITES_PER_RUN), 10) || MAX_SITES_PER_RUN;
const LIMIT = Math.min(MAX_SITES_PER_RUN, Math.max(1, requestedLimit));
const QUEUE_FILE = process.env.QUEUE_FILE || DEFAULT_QUEUE;
const BLOCKLIST_FILE = process.env.BLOCKLIST || DEFAULT_BLOCKLIST;
const QUARANTINE_FILE = process.env.QUARANTINE || DEFAULT_QUARANTINE;
const RESULTS_FILE = path.join(OUT, 'results.json');

if (requestedLimit > MAX_SITES_PER_RUN) console.warn(`[capture-batch] LIMIT=${requestedLimit} clamped to ${MAX_SITES_PER_RUN}`);
if (!hasEnoughDisk()) process.exit(1);
if (!acquireLock()) process.exit(1);

const todaysResults = readJson(RESULTS_FILE, { sites: [], results: [] });
const { sites: SITES, skipped: SKIPPED } = selectSites(QUEUE_FILE, LIMIT, process.env.ONLY || '', {
  blocklist: loadDomainList(BLOCKLIST_FILE),
  quarantine: loadDomainList(QUARANTINE_FILE),
  ledger: readJson(LEDGER_FILE, {}),
  doneToday: new Set(todaysResults.sites.map((s) => s.site)),
});
console.log(`[capture-batch] out=${OUT} queue=${QUEUE_FILE} limit=${LIMIT} sites=${SITES.length} skipped=${JSON.stringify(SKIPPED)}`);
if (!SITES.length) {
  console.error('No sites to capture after queue/blocklist/quarantine/ledger/ONLY filters.');
  process.exit(0);
}

const require = createRequire(path.join(PLAYWRIGHT_DIR, 'package.json'));
const { chromium } = require('playwright');

const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, userAgent: DESKTOP_UA },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: MOBILE_UA },
};
const THAI = { locale: 'th-TH', timezoneId: 'Asia/Bangkok', extraHTTPHeaders: { 'Accept-Language': 'th-TH,th;q=0.9,en;q=0.8' } };
const DELAY_MS = 3000;
const MAX_SHOT_CSS_HEIGHT = { desktop: 30000, mobile: 15000 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (u) => new URL(u).hostname.replace(/^www\./, '');

// ---------- robots.txt ----------
async function loadRobots(origin) {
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
function robotsAllows(rules, url) {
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
async function capture(browser, url, vpName, pageKind, opts = {}) {
  const ctxOpts = opts.defaults ? { viewport: { width: 1440, height: 900 } } : { ...VIEWPORTS[vpName], ...THAI };
  const ctx = await browser.newContext(ctxOpts);
  if (opts.stealth) await ctx.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => undefined }));
  await ctx.addInitScript(PAGE_HELPERS);
  const page = await ctx.newPage();
  const vendors = new Set();
  page.on('request', (r) => { const m = /onetrust|cookiebot|cookieyes|cookiewow|pdpa\.pro|cookie-script|usercentrics|didomi|trustarc|osano|line\.me|lin\.ee|zwiz|botnoi|zendesk|tawk|intercom|facebook\.com\/plugins|chatwoot|recaptcha|hcaptcha|challenges\.cloudflare/i.exec(r.url()); if (m) vendors.add(m[0].toLowerCase()); });
  const rec = { site: slug(url), url, viewport: opts.defaults ? 'probe-default' : vpName, pageKind, stealth: !!opts.stealth };
  const t0 = Date.now();
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    rec.status = res ? res.status() : null;
    await settle(page);
    if (opts.extraWait) await sleep(opts.extraWait);
    rec.finalUrl = page.url();
    Object.assign(rec, await page.evaluate(() => __cap.page()));
    rec.overlaysInitial = await page.evaluate(() => __cap.summary());
    if (opts.defaults) {
      await page.screenshot({ path: path.join(SHOTS, `${rec.site}__probe.jpg`), type: 'jpeg', quality: 70 });
    } else {
      const base = path.join(SHOTS, `${rec.site}__${pageKind}__${vpName}`);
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

function isBlocked(r) {
  return !!(r.error || (r.status && r.status >= 400) || r.blockText || (r.textLen !== undefined && r.textLen < 200));
}

// pick up to 2 secondary pages: one fund/product, one account/pricing landing
function pickSecondary(home, links, rules) {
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

async function main() {
  const browser = await chromium.launch({ headless: true });
  const stealthBrowser = await chromium.launch({ headless: true, args: ['--disable-blink-features=AutomationControlled'] });
  // resume today's file; with ONLY, the matching sites are replaced instead of kept
  const rerun = (s) => ONLY && ONLY.some((o) => s.includes(o));
  const results = todaysResults.results.filter((r) => !rerun(r.site));
  const sites = todaysResults.sites.filter((s) => !rerun(s.site));
  for (const home of SITES) {
    if (!hasEnoughDisk()) { console.error('[capture-batch] stopping early: low disk'); break; }
    const origin = new URL(home).origin; const rules = await loadRobots(origin);
    const site = { site: slug(home), home, robotsRules: rules.length };
    console.log('==', site.site);
    // 1. probe with Playwright defaults (HeadlessChrome UA, en-US)
    const probe = await capture(browser, home, 'desktop', 'home', { defaults: true });
    results.push(probe); await sleep(DELAY_MS);
    site.probeBlocked = isBlocked(probe);
    // 2. realistic desktop home
    let h = await capture(browser, home, 'desktop', 'home', { collectLinks: true });
    site.mainBlocked = isBlocked(h);
    let b = browser, extra = {};
    if (site.mainBlocked) {
      await sleep(DELAY_MS);
      const h2 = await capture(stealthBrowser, home, 'desktop', 'home', { collectLinks: true, stealth: true, extraWait: 12000 });
      site.stealthBlocked = isBlocked(h2);
      if (!site.stealthBlocked) { h = h2; b = stealthBrowser; extra = { stealth: true }; }
      else results.push(h2);
    }
    const links = h.links || []; delete h.links; results.push(h);
    const secondary = isBlocked(h) ? [] : pickSecondary(home, links, rules);
    site.secondary = secondary;
    const pages = [{ kind: 'home', url: home }, ...secondary];
    for (const p of pages) {
      for (const vp of ['desktop', 'mobile']) {
        if (p.kind === 'home' && vp === 'desktop') continue;
        await sleep(DELAY_MS);
        const r = await capture(b, p.url, vp, p.kind, extra);
        console.log(`  ${p.kind} ${vp} status=${r.status} h=${r.height} ${r.error || ''}`);
        results.push(r);
      }
    }
    // hard fail = desktop home still blocked after the stealth retry; retried on a later day, not today
    site.hardFail = isBlocked(h);
    if (site.hardFail) {
      const reason = h.error || h.blockText || (h.status >= 400 ? `HTTP ${h.status}` : `textLen ${h.textLen}`);
      site.hardFailCount = recordHardFail(hostOf(home), reason);
    }
    sites.push(site);
    writeJson(RESULTS_FILE, { sites, results });
    if (!site.hardFail) {
      const ledger = readJson(LEDGER_FILE, {});
      ledger[hostOf(home)] = { capturedOn: TODAY, out: OUT };
      writeJson(LEDGER_FILE, ledger);
    }
    await sleep(DELAY_MS);
  }
  await browser.close(); await stealthBrowser.close();
  console.log('done', results.length);
}
main().catch((e) => { console.error(e); process.exit(1); });
