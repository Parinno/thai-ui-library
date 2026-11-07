// Page picker (#12 module 3): home plus up to 2 public pages from the home page's nav/footer links.
// A link is a candidate when it stays on the home's registrable domain and matches a preferred
// keyword. Candidates are opened best-first; one that ends on a login wall, another domain or an
// HTTP error is skipped. Links without a keyword are never picked.
import { getDomain } from 'tldts';
import { VIEWPORTS, THAI, settle } from './page-capturer.mjs';

const MAX_EXTRA_PAGES = 2;
const MAX_CANDIDATES_OPENED = 6;

// Highest weight first, in the order #12 prefers them. English words match whole words ("fund"
// not in "refund"; no bare "price", which brands such as Fisher-Price carry). Thai has no word
// breaks, so Thai keywords match anywhere, except เกี่ยวกับ ("regarding"), which only means
// "about" as เกี่ยวกับเรา / เกี่ยวกับบริษัท or at the start of the link text.
const PREFERENCES = [
  { weight: 4, pattern: /\b(pricing|fees?)\b|ราคา|ค่าธรรมเนียม/ },
  { weight: 3, pattern: /\b(products?|funds?)\b|ผลิตภัณฑ์|กองทุน|สินค้า/ },
  { weight: 2, pattern: /\babout\b|^เกี่ยวกับ|เกี่ยวกับ(เรา|บริษัท)/ },
  { weight: 1, pattern: /\b(sign[ -]?up|register)\b|สมัคร/ },
];

const LOGIN_PATH_SEGMENTS = new Set(['login', 'log-in', 'signin', 'sign-in', 'sso', 'auth', 'oauth', 'เข้าสู่ระบบ']);
const LOGIN_HOST_LABELS = new Set(['login', 'auth', 'sso', 'signin', 'accounts']);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const registrableDomain = (url) => getDomain(url.hostname) ?? url.hostname;
const sameAddress = (a, b) =>
  a.origin === b.origin && a.pathname.replace(/\/$/, '') === b.pathname.replace(/\/$/, '') && a.search === b.search;

function readablePath(url) {
  try { return decodeURIComponent(url.pathname); } catch { return url.pathname; }
}

function scoreLink(text, url) {
  const haystack = `${text} ${readablePath(url).replace(/[/_.-]+/g, ' ')}`.toLowerCase();
  const match = PREFERENCES.find((p) => p.pattern.test(haystack));
  return match ? match.weight : 0;
}

function isLoginWall(url) {
  const segments = readablePath(url).toLowerCase().split('/').map((s) => s.replace(/\.\w+$/, ''));
  return segments.some((s) => LOGIN_PATH_SEGMENTS.has(s)) || LOGIN_HOST_LABELS.has(url.hostname.split('.')[0]);
}

// Links inside the page's nav/header/footer, in document order. Those are landmarks, including
// inside open shadow roots (finnomena.com renders its header and footer as web components), plus
// blocks classed or id'd as nav/menu/header/footer within 3 levels of <body> (lazada.co.th has no
// landmarks). Deeper classed blocks, such as a card-header, are page content.
function navAndFooterLinks() {
  const landmarks = 'nav, header, footer, [role=navigation], [role=banner], [role=contentinfo]';
  const chromeName = /(^|[-_])(nav|navbar|navigation|menu|header|footer)([-_]|$)/i;
  const depthBelowBody = (element) => {
    let depth = 0;
    for (let e = element; e && e !== document.body; e = e.parentElement) depth++;
    return depth;
  };
  const isClassedChrome = (element) =>
    [element.id, ...element.classList].some((name) => chromeName.test(name)) && depthBelowBody(element) <= 3;

  const roots = [document];
  for (let i = 0; i < roots.length; i++) {
    for (const element of roots[i].querySelectorAll('*')) if (element.shadowRoot) roots.push(element.shadowRoot);
  }
  const areas = roots.flatMap((root) => [...root.querySelectorAll(landmarks)]);
  areas.push(...[...document.body.querySelectorAll('[id], [class]')].filter(isClassedChrome));
  const links = new Set();
  for (const area of areas) for (const a of area.querySelectorAll('a[href]')) links.add(a);
  return [...links].map((a) => ({
    href: a.href,
    text: (a.innerText || a.textContent || a.getAttribute('aria-label') || a.title || '').replace(/\s+/g, ' ').trim(),
  }));
}

function rankCandidates(links, home) {
  const seen = new Set();
  const candidates = [];
  for (const [order, link] of links.entries()) {
    let url;
    try { url = new URL(link.href); } catch { continue; }
    url.hash = '';
    if (!/^https?:$/.test(url.protocol) || registrableDomain(url) !== registrableDomain(home)) continue;
    if (sameAddress(url, home) || seen.has(url.href)) continue;
    seen.add(url.href);
    const score = scoreLink(link.text, url);
    if (score > 0) candidates.push({ url, score, order });
  }
  return candidates.sort((a, b) => b.score - a.score || a.order - b.order);
}

// Opens a candidate and returns where it really lands, or null when that is not a public page.
async function publicLanding(page, url, home) {
  const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const landed = new URL(page.url());
  landed.hash = '';
  if (!response || response.status() >= 400) return null;
  if (registrableDomain(landed) !== registrableDomain(home) || isLoginWall(landed)) return null;
  return landed;
}

// Returns the URLs to capture: homeUrl first, then up to 2 picked pages.
export async function pickPages(browser, homeUrl, { delayMs = 3000, settleMs = 2500 } = {}) {
  const context = await browser.newContext({ ...VIEWPORTS.desktop, ...THAI });
  try {
    const page = await context.newPage();
    await page.goto(homeUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await settle(page, settleMs);
    const home = new URL(page.url());
    const picked = [];
    const candidates = rankCandidates(await page.evaluate(navAndFooterLinks), home);
    for (const candidate of candidates.slice(0, MAX_CANDIDATES_OPENED)) {
      if (picked.length === MAX_EXTRA_PAGES) break;
      await sleep(delayMs);
      // A candidate that times out is simply not picked; the next one is tried.
      const landed = await publicLanding(page, candidate.url, home).catch(() => null);
      if (!landed || sameAddress(landed, home) || picked.some((p) => sameAddress(p, landed))) continue;
      picked.push(landed);
    }
    return [homeUrl, ...picked.map((url) => url.href)];
  } finally {
    await context.close();
  }
}
