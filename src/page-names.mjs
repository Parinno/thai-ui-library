// What a captured page is for, and the name it goes by. A page listed in data/names/pages.tsv takes that job and
// those words. Any other page is read by rule from what the library already holds: its address, title and menu words.
// A rule that is not sure gives no job, and the page goes by the site's own words.
import { JOBS, thaiOfJob } from './page-jobs.mjs';

const SEPARATOR = /\s*[|»•·―—–]\s*|\s+[-:~]+\s+|\s*::+\s*|\s+I\s+(?=[A-Z฀-๿])|:\s+/;
// Wording that says nothing about which page it is.
const HOLLOW = /^(อ่านเพิ่มเติม|อ่านต่อ|ดูเพิ่มเติม|ดูทั้งหมด|ทั้งหมด|เพิ่มเติม|รายละเอียด|คลิก.*|read more|more( details)?|view( all| more)?|see (all|more)|learn more|details?|click.*|next|ไปยัง.*|untitled|archives?|หน้าแรก|home|สมัครเลย|here|main|index)$/i;
const ID_PART = /^(\d+([-_.].*)?|[0-9a-f-]{16,}|.*\d{4,}.*|[A-Z0-9]{8,})$/;
// Thai organisations open a unit's name with what kind of unit it is.
const UNIT = /^(กอง(?!ทุน)|สำนัก(?!งาน)|ฝ่าย|กลุ่มงาน|ศูนย์(?!บริการ|ช่วยเหลือ|รวม))/;
const LANGUAGE = /^(th|en|th-th|thai|index\.(php|html?)|home|aa|www|web|site|page|pages|main|view|detail|details|category)$/i;

const jobNamed = (job) => JOBS.find((rule) => rule.job === job);
const squash = (text) => text.toLowerCase().replace(/[^a-z0-9฀-๿]/g, '');
const tidy = (text) => (text ?? '').split('\n').map((line) => line.trim()).find((line) => line.length > 1)?.replace(/[​﻿]/g, '').replace(/\s+/g, ' ').replace(/ Archives?$/i, '') ?? '';
// Thai vowel and tone marks take no width, so they do not count towards a short label.
const isShort = (text) => Boolean(text) && [...text.replace(/[ัิ-ฺ็-๎]/g, '')].length <= 42;

function decoded(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const addressParts = (url) => decoded(new URL(url).pathname).split('/').filter(Boolean);
const isHome = (url) => new URL(url).search === '' && addressParts(url).every((part) => LANGUAGE.test(part));

// The parts of each title that say which site it is: shared by many pages, on the home page, or the site's own name.
function siteWords(domain, name, pages) {
  const parts = (page) => new Set(tidy(page.title).split(SEPARATOR).map(squash).filter(Boolean));
  const seen = new Map();
  for (const page of pages) for (const part of parts(page)) seen.set(part, (seen.get(part) ?? 0) + 1);
  const common = Math.max(2, Math.ceil(pages.length * 0.3));
  const onHome = new Set(pages.filter((page) => isHome(page.url)).flatMap((page) => [...parts(page)]));
  const label = squash(domain.split('.')[0]);
  const own = new Set([label, squash(name ?? ''), squash(domain), `${label}com`, `${label}thailand`]);
  return (part) => {
    const key = squash(part);
    return !key || (seen.get(key) ?? 0) >= common || onHome.has(key) || own.has(key);
  };
}

function readByRule(page, domain, isSite) {
  if (isHome(page.url)) return { job: 'Home', words: '' };
  if (page.emptyPage === 'not-found') return { job: 'Page not found', words: '' };
  if (page.emptyPage === 'empty-cart') return { job: 'Empty cart', words: '' };
  const title = tidy(page.title);
  const empty = ['Page not found', 'Empty cart'].find((job) => jobNamed(job).label.test(title));
  if (empty) return { job: empty, words: '' };

  const own = title.split(SEPARATOR).map((part) => part.trim()).find((part) => part.length > 1 && !isSite(part) && !HOLLOW.test(part)) ?? '';
  const menuLine = tidy(page.menu);
  const menu = HOLLOW.test(menuLine) || isSite(menuLine) ? '' : menuLine;
  const address = addressParts(page.url);
  const parts = address.filter((part) => !LANGUAGE.test(part));
  const last = parts.at(-1) ?? '';
  const inside = parts.slice(0, -1);
  const deep = parts.length >= 2 || ID_PART.test(last) || /[?&](id|p|fid|tid)=\w+/i.test(page.url);
  const long = !isShort(own || menu);
  const allowed = (rule) => !rule.notOn?.test(domain);
  const byLabel = (text) => (isShort(text) ? JOBS.find((rule) => rule.label?.test(text) && allowed(rule)) : undefined);
  const byPath = (part) => JOBS.find((rule) => rule.path?.test(part.replace(/\.(php|html?|aspx?)$/i, '')) && allowed(rule));
  const words = isShort(own) ? own : isShort(menu) ? menu : own || menu;
  const parent = [...inside].reverse().map(byPath).find(Boolean);
  // A Thai address spells out the page's name, so it reads like menu words.
  let self = byPath(last) ?? (/[ก-๙]/.test(last) ? byLabel(last.replace(/-/g, ' ')) : undefined);
  // A programme's "promo" among its videos is a trailer, not an offer.
  if (self?.job === 'Promotions' && parent?.job === 'Videos') self = parent;
  const fromMenu = byLabel(menu);
  // A title is often a sentence that only mentions a job. On its own it counts when the job's wording is most of it.
  let fromTitle = byLabel(own);
  if (fromTitle && fromTitle !== self && fromTitle !== parent && own.match(fromTitle.label)[0].length * 2 < own.length) fromTitle = undefined;
  const item = (job) => ({ job, words, item: true });

  if (/^product[-_]?detail/i.test(last)) return item('Product');
  if (/^tracking$/i.test(last) && /^orders?$/i.test(inside.at(-1) ?? '')) return { job: 'Order tracking', words };
  if (/\.(ac|go|or)\.th$/.test(domain) && UNIT.test(words)) return item('Department');
  if (parent?.job === 'Restaurants' && !byPath(last)) return item('Restaurant');
  // One item of a list: a headline, or an address with an id, under a list whose items have names of their own.
  if (parent?.nested && self === parent) return item(parent.detail);
  // Under /product/, a lone lower-case word names a range and anything else one product.
  if (/^products?$/i.test(inside.at(-1) ?? '') && !self) return item(/^[a-z]+$/.test(last) ? 'Products' : 'Product');
  if (/^products?$/i.test(inside.at(-2) ?? '') && ID_PART.test(inside.at(-1)) && !self) return item('Product');
  if (parent?.job === 'Products' && !self && fromMenu !== parent && fromTitle !== parent && !ID_PART.test(last)) return item('Products');
  if (parent?.detail && deep && !self) {
    if ([fromMenu, fromTitle].includes(parent) && !ID_PART.test(last)) return item(parent.job);
    if (long || ID_PART.test(last) || !(fromMenu ?? fromTitle)) return item(parent.detail);
  }
  if (/^news-\d+$/i.test(last)) return item('News article');
  if (/^(19|20)\d\d$/.test(address[0] ?? '') && /^\d\d$/.test(address[1] ?? '') && address.length > 2) return item('Article');

  let rule = fromMenu ?? fromTitle ?? self;
  if (fromMenu && fromTitle && fromMenu !== fromTitle) rule = [self, parent].find((found) => found && [fromMenu, fromTitle].includes(found)) ?? fromTitle;
  // An about-us page often opens on the company's history.
  if (self?.job === 'About us' && rule?.job === 'History' && !fromMenu) rule = self;
  // A branch page is often reached through a "contact us" menu entry: its own address says more.
  if (self?.job === 'Branches and locations' && rule?.job === 'Contact us') rule = self;
  if (rule && !(long && !self && !fromMenu)) return { job: rule.job, words, menu };
  return { job: '', words: words || plainPart(parts) };
}

// The last part of an address that reads as words.
const plainPart = (parts) => [...parts].reverse().map((part) => part.replace(/\.(php|html?|aspx?)$/i, '')).find((part) => !ID_PART.test(part))?.replace(/[-_]/g, ' ') ?? '';

// Words that only repeat the job add nothing to it.
function repeatsJob(words, job) {
  const rule = jobNamed(job);
  const thai = thaiOfJob(job) ?? '';
  return squash(words) === squash(job) || squash(words.replace(/(ทั้งหมด|รวม|หน้า)/g, '')) === squash(thai)
    || rule?.label?.exec(words)?.[0] === words;
}

const compose = (job, words) => (job && words ? `${job}: ${words}` : job || words);

// The names of one site's pages: Map(address -> { pageName, job, jobTh }). No two addresses share a name.
// `listed` is data/names/pages.tsv; `pages` are { url, title, menu?, emptyPage? }.
export function namePages({ domain, name }, pages, listed = new Map()) {
  const isSite = siteWords(domain, name, pages);
  const ordered = [...pages].sort((a, b) => Number(listed.has(b.url)) - Number(listed.has(a.url)) || a.url.localeCompare(b.url));
  const read = ordered.map((page) => ({ url: page.url, ...(listed.get(page.url) ?? readByRule(page, domain, isSite)), listed: listed.has(page.url) }));

  const times = new Map();
  for (const entry of read) times.set(entry.job, (times.get(entry.job) ?? 0) + 1);
  // Two pages of one job with the same words are told apart by the menu words that led to them.
  for (const entry of read) {
    const twin = read.some((other) => other !== entry && other.job === entry.job && squash(other.words) === squash(entry.words));
    if (!entry.listed && entry.job && twin && entry.menu && squash(entry.menu) !== squash(entry.words)) entry.words = entry.menu;
  }

  const names = new Map();
  const used = new Set();
  for (const entry of read) {
    let { job, words } = entry;
    // A listed page is shown as listed. A rule adds its words only where the job alone does not say which page.
    if (!entry.listed && job && !(words && (entry.item || times.get(job) > 1) && !repeatsJob(words, job))) words = '';
    const plain = compose(job, words) || addressParts(entry.url).at(-1) || domain;
    let pageName = plain;
    const address = addressParts(entry.url).at(-1);
    if (used.has(pageName) && address) pageName = `${plain} (${address})`;
    for (let n = 2; used.has(pageName); n += 1) pageName = `${plain} (${n})`;
    used.add(pageName);
    names.set(entry.url, { pageName, job: job || null, jobTh: job ? thaiOfJob(job) : null });
  }
  return names;
}
