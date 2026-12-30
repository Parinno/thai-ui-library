// Which pages of a site to open after the home page and the page kinds: links with a new address shape, spread across the
// site's sections. Whether a page is really new is known only once it is loaded (alikeLayout in page-capture.mjs).
import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { DELAY_MS, NEVER_OPEN, NOT_A_KIND, addressKey, robotsAllows, sleep } from './page-capture.mjs';
import { DESKTOP_UA } from '../src/capture-rules.mjs';

const PER_SHAPE = 2;
// A folder with more entries than this holds items of one kind (products, articles), not sections of a site.
const MANY_SIBLINGS = 25;
const FILE = /\.(pdf|jpe?g|png|gif|webp|svg|zip|rar|docx?|xlsx?|pptx?|mp3|mp4|xml|json|apk)$/i;
// The same pages again in another language. Thai is what the library is for.
const OTHER_LANGUAGE = /^\/(en|zh|cn|jp|ja|my|km)(-[a-z]{2})?(\/|$)/i;
const CART = /\/(cart|basket|shopping-?cart|checkout\/cart)\/?$/i;
// Opening one of these changes something on the site.
const CHANGES_STATE = /add[-_]to[-_](cart|wishlist)|unsubscribe|log-?out/i;
const MAX_SITEMAP_FILES = 4;

const hostOfUrl = (u) => u.hostname.replace(/^www\./, '');

// The address if this site lets us open it without signing in, else null.
function openable(home, rules, href, text = '') {
  let url;
  try { url = new URL(href, home); } catch { return null; }
  url.hash = '';
  if (!/^https?:$/.test(url.protocol) || hostOfUrl(url) !== hostOfUrl(new URL(home))) return null;
  if ([url.href, text].some((value) => NEVER_OPEN.test(value) || CHANGES_STATE.test(value))) return null;
  return robotsAllows(rules, url.href) ? url : null;
}

// The site's own link to its cart, or null. It is opened signed out and new, so it is empty.
export function cartLink(home, links, rules) {
  for (const link of links) {
    const url = openable(home, rules, link.href, link.text);
    if (url && CART.test(url.pathname)) return url.href;
  }
  return null;
}

export const pageName = (url) => `page-${createHash('sha1').update(addressKey(url)).digest('hex').slice(0, 8)}`;

// taken: address keys never to offer (pages the site already has, or that were already opened and not kept).
export function createPageChooser(home, rules, taken = new Set()) {
  const found = new Map(); // address key -> { url, parts, source }
  const children = new Map(); // folder -> the names seen in it
  const shapeTries = new Map();
  const sectionTries = new Map();
  const tried = new Set([...taken, addressKey(home)]);

  // A part is a path segment or a query parameter. Its folder is what it is one of.
  function partsOf(url) {
    const path = url.pathname.split('/').filter(Boolean);
    return [
      ...path.map((value, i) => ({ folder: path.slice(0, i).join('/'), value })),
      ...[...url.searchParams].sort().map(([name, value]) => ({ folder: `${url.pathname}?${name}`, name, value })),
    ];
  }

  function shapeOf(parts) {
    return parts.map(({ folder, name, value }) => {
      const slot = /^\d+$/.test(value) || children.get(folder).size > MANY_SIBLINGS ? '*' : value;
      return name ? `?${name}=${slot}` : `/${slot}`;
    }).join('');
  }

  const sectionOf = (parts) => (parts[0] && !parts[0].name ? parts[0].value : '');

  // source: how close to the front of the site the link was: 0 home menus, 1 home body, 2 a kept page, 3 the sitemap.
  function add(href, source, text = '') {
    const url = openable(home, rules, href, text);
    if (!url || FILE.test(url.pathname) || CART.test(url.pathname) || [url.href, text].some((value) => NOT_A_KIND.test(value))) return;
    if (OTHER_LANGUAGE.test(url.pathname) && !OTHER_LANGUAGE.test(new URL(home).pathname)) return;
    const key = addressKey(url.href);
    const known = found.get(key);
    if (known) { known.source = Math.min(known.source, source); return; }
    const parts = partsOf(url);
    found.set(key, { url: url.href, parts, source });
    for (const { folder, value } of parts) {
      if (!children.has(folder)) children.set(folder, new Set());
      children.get(folder).add(value);
    }
  }

  // Counts an opened page, so its shape and section are not favoured again.
  function opened(url) {
    const key = addressKey(url);
    if (tried.has(key)) return;
    tried.add(key);
    const parts = found.get(key)?.parts;
    if (!parts) return;
    for (const [tries, group] of [[shapeTries, shapeOf(parts)], [sectionTries, sectionOf(parts)]]) tries.set(group, (tries.get(group) ?? 0) + 1);
  }

  // The next address to open, or null when none is left. `skip` names addresses the caller already has, so they
  // use no try of their shape.
  function next(skip = () => false) {
    let best = null;
    for (const [key, { url, parts, source }] of found) {
      if (tried.has(key) || skip(url)) continue;
      const tries = shapeTries.get(shapeOf(parts)) ?? 0;
      if (tries >= PER_SHAPE) continue;
      const cost = tries * 6 + (sectionTries.get(sectionOf(parts)) ?? 0) + source * 1.2 + parts.length * 0.4;
      if (!best || cost < best.cost) best = { url, cost };
    }
    if (best) opened(best.url);
    return best?.url ?? null;
  }

  // How many pages next() could still offer: per shape, the tries it has left or the addresses it has, whichever is fewer.
  // A thousand addresses of one shape are two pages, not a thousand.
  function left(skip = () => false) {
    const waiting = new Map();
    for (const [key, { url, parts }] of found) {
      if (!tried.has(key) && !skip(url)) waiting.set(shapeOf(parts), (waiting.get(shapeOf(parts)) ?? 0) + 1);
    }
    let count = 0;
    for (const [shape, n] of waiting) count += Math.min(n, Math.max(0, PER_SHAPE - (shapeTries.get(shape) ?? 0)));
    return count;
  }

  return { add, opened, next, left };
}

// The words of the link that led to each page, kept for naming the page. A link in the header, menu or footer says
// more than one in the body, and the first link seen wins within each. Reading these opens no page and changes no choice.
export function createMenuWords() {
  const words = new Map(); // address key -> { text, inNav }
  return {
    note({ href, text, inNav }) {
      const line = (text ?? '').split('\n').map((part) => part.trim()).find(Boolean);
      if (!line) return;
      let key;
      try { key = addressKey(href); } catch { return; }
      const known = words.get(key);
      if (!known || (inNav && !known.inNav)) words.set(key, { text: line, inNav: Boolean(inNav) });
    },
    of(url) { return words.get(addressKey(url))?.text ?? null; },
  };
}

async function readSitemap(url, until = Infinity) {
  const res = await fetch(url, { headers: { 'User-Agent': DESKTOP_UA }, signal: AbortSignal.timeout(Math.min(10_000, Math.max(1, until - Date.now()))) });
  if (!res.ok) return '';
  const bytes = Buffer.from(await res.arrayBuffer());
  return (bytes[0] === 0x1f && bytes[1] === 0x8b ? zlib.gunzipSync(bytes) : bytes).toString('utf8');
}

// Page addresses from the sitemaps robots.txt names (or the two usual places), following an index into a few of its files.
export async function sitemapUrls(origin, rules, delayMs = DELAY_MS, until = Infinity) {
  const queue = rules.sitemaps?.length ? [...rules.sitemaps] : [`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`];
  const pages = [];
  for (let read = 0; read < MAX_SITEMAP_FILES && queue.length && Date.now() < until; read++) {
    if (read) await sleep(delayMs);
    const file = queue.shift();
    let xml = '';
    // a sitemap that cannot be read only means fewer links to choose from
    try { if (robotsAllows(rules, file)) xml = await readSitemap(file, until); } catch {}
    const found = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => m[1].replaceAll('&amp;', '&'));
    if (/<sitemapindex/i.test(xml)) queue.unshift(...found);
    else pages.push(...found);
  }
  return pages;
}
