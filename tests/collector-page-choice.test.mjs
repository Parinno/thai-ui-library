// Which pages a visit takes. Intent: the captain's report that a site has far more than the pages kept ("ควรเก็บลึกๆ เหมือน
// mobbin รวมหน้าย่อย ๆ เช่น 404") and the approved part: page kinds first, then pages found in links and the sitemap, at most 2
// per address shape, a page whose layout is at least 75% like a kept one is not shot, the site's not-found page and empty
// cart are kept and labelled, at most 10 pages a visit, and a redirect after load is waited out (yuanta.co.th, sesa37.go.th).
// From the trial on real sites: a page that moves while it is being photographed (ktc.co.th), a designed not-found page of few
// words (finnomena.com) and a form that names its CAPTCHA (ktc.co.th) are not reasons to lose a page or end a visit.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { alikeLayout, capture } from '../collector/page-capture.mjs';
import { createMenuWords, createPageChooser } from '../collector/page-chooser.mjs';
import { pageTitleOf, usableShots } from '../src/capture-ingest.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORDS = 'ข้อมูลผลิตภัณฑ์และบริการสำหรับลูกค้า '.repeat(12);
const MENU = '<header><nav><a href="/about">เกี่ยวกับเรา</a> <a href="/cart">ตะกร้า</a> <a href="/catalog/1">สินค้า 1</a></nav></header>';
const html = (body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>หน้า</title>${MENU}${body}`;
// a page whose main blocks carry its own class names, so each name is its own layout
const layout = (name, extra = '') => html(['top', 'list', 'detail', 'aside'].map((part) => `<section class="${name}-${part}"><p>${WORDS}</p></section>`).join('') + extra);

// What a home page says about its site: Open Graph, application-name, and a JSON-LD graph with an organisation in it.
const SITE_META = `<meta property="og:site_name" content="Fixture Shop"><meta name="application-name" content="Fixture App">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [
  { '@type': 'BreadcrumbList', name: 'not the site' },
  { '@type': 'Organization', name: 'ร้านฟิกซ์เจอร์ จำกัด', alternateName: ['Fixture Shop Co., Ltd.', 'FXS'] },
] })}</script>`;

const ROUTES = {
  '/': () => layout('home').replace('<title>', `${SITE_META}<title>`),
  '/about': () => layout('about'),
  '/cart': () => layout('cart'),
  '/sitemap.xml': (origin) => `<urlset>${['/catalog/1', '/catalog/2', '/catalog/3', '/h/signup', '/i/claim', '/j/quote', '/a/calculator', '/b/branches', '/c/history', '/d/awards', '/e/board', '/f/report', '/g/events']
    .map((p) => `<url><loc>${origin}${p}</loc></url>`).join('')}</urlset>`,
  // three addresses of one shape, all with one layout
  '/catalog/1': () => layout('product'),
  '/catalog/2': () => layout('product'),
  '/catalog/3': () => layout('product'),
  '/a/calculator': () => layout('calculator'),
  '/b/branches': () => layout('branches'),
  '/c/history': () => layout('history'),
  '/d/awards': () => layout('awards'),
  '/e/board': () => layout('board'),
  '/f/report': () => layout('report'),
  '/g/events': () => layout('events'),
  // three forms in a row that name their CAPTCHA
  '/h/signup': () => layout('signup', '<p>กรอก CAPTCHA</p>'),
  '/i/claim': () => layout('claim', '<p>กรอก CAPTCHA</p>'),
  '/j/quote': () => layout('quote', '<p>กรอก CAPTCHA</p>'),
  // moves once it is scrolled, which happens while it is being photographed
  '/moves-on-scroll': () => html(`<div style="height:4000px"><p>${WORDS}</p></div><script>addEventListener('scroll', () => location.replace('/about'), { once: true })</script>`),
  '/moved': () => html(`<p>${WORDS}</p><script>addEventListener('load', () => setTimeout(() => location.replace('/about'), 2600))</script>`),
};

let server;
let origin;
let browser;
let dir;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-choice-'));
  server = http.createServer((req, res) => {
    const route = ROUTES[req.url];
    res.writeHead(route ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    if (route) return res.end(route(origin));
    // a server's own error text, and the site's designed not-found page: few words, but it leads somewhere
    if (req.url === '/bare-error') return res.end('<h1>404 Not Found</h1>');
    res.end(req.url === '/robots.txt' ? '' : html('<section style="height:700px;background:#2a5"><p>ไม่พบหน้านี้</p></section>'));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a page that sends the browser on after loading is read where it lands', async () => {
  const record = await capture(browser, `${origin}/moved`, 'desktop', 'about', { shotsDir: dir });
  assert.equal(record.error, undefined);
  assert.equal(new URL(record.finalUrl).pathname, '/about');
});

test('a page that moves while it is being photographed is taken where it lands', async () => {
  const record = await capture(browser, `${origin}/moves-on-scroll`, 'desktop', 'services', { shotsDir: dir });
  assert.equal(record.error, undefined);
  assert.equal(record.shot, 'ok');
  assert.equal(new URL(record.finalUrl).pathname, '/about');
});

test('a server error text with no link is blocked, even where a not-found page is asked for', async () => {
  const record = await capture(browser, `${origin}/bare-error`, 'desktop', 'not-found', { shotsDir: dir, emptyPage: 'not-found', layouts: [] });
  assert.equal(record.shot, 'blocked');
});

test('two layouts are alike from three quarters of their blocks', () => {
  assert.equal(alikeLayout('a b c d', ['x y', 'a b c']), true); // 3 of 4
  assert.equal(alikeLayout('a b c d', ['a b c e']), false); // 3 of 5
  assert.equal(alikeLayout('a b c d', []), false);
});

test('the chooser opens two pages of one address shape, goes round the sections, and keeps to robots.txt', () => {
  const home = 'https://www.shop.co.th/';
  const chooser = createPageChooser(home, [{ allow: false, val: '/private' }]);
  const links = ['/item/1', '/item/2', '/item/3', '/help/returns', '/help/shipping', '/about/team', '/private/x', '/cart?add-to-cart=5',
    '/en/about', '/file.pdf', '/privacy-policy', 'https://other.co.th/a'];
  for (const link of links) chooser.add(new URL(link, home).href, 1);
  const opened = [];
  for (let url = chooser.next(); url; url = chooser.next()) opened.push(new URL(url).pathname);
  assert.deepEqual(opened, ['/item/1', '/help/returns', '/about/team', '/help/shipping', '/item/2']);
});

test('the words of a link are kept for the page it leads to, the menu entry over a body link, and an empty link adds none', () => {
  const menu = createMenuWords();
  menu.note({ href: 'https://shop.co.th/promo/1', text: 'ดูเพิ่มเติม', inNav: false });
  menu.note({ href: 'https://shop.co.th/promo/1', text: '\n โปรโมชัน \nทั้งหมด', inNav: true });
  menu.note({ href: 'https://shop.co.th/promo/1', text: 'อ่านต่อ', inNav: true });
  menu.note({ href: 'https://shop.co.th/faq', text: '  ', inNav: true });
  menu.note({ href: 'not an address', text: 'x', inNav: true });
  assert.equal(menu.of('https://www.shop.co.th/promo/1/'), 'โปรโมชัน');
  assert.equal(menu.of('https://shop.co.th/faq'), null);
});

test('a folder of more than 25 names is one address shape', () => {
  const home = 'https://shop.co.th/';
  const chooser = createPageChooser(home, []);
  for (let i = 0; i < 26; i++) chooser.add(`${home}p/name-${'abcdefghijklmnopqrstuvwxyz'[i]}`, 3);
  let opened = 0;
  while (chooser.next()) opened++;
  assert.equal(opened, 2);
});

test('a visit to a known site takes the page kinds, the empty pages, then new layouts, up to 10 pages', async () => {
  const run = path.join(dir, 'run');
  fs.mkdirSync(run);
  fs.writeFileSync(path.join(run, 'queue.jsonl'), `${origin}/\n`);
  // an entry as written before layouts were kept
  fs.mkdirSync(path.join(run, 'state'));
  fs.writeFileSync(path.join(run, 'state/captured-hosts.json'), JSON.stringify({ '127.0.0.1': { capturedOn: '2026-11-08', out: run, runId: 'r', kinds: { home: `${origin}/` }, complete: false } }));
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(run, 'queue.jsonl'), past, past); // the collector waits out a queue still being written
  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, COLLECTOR_PAUSE_SCALE: '0', DEEPEN: 'on', MODE: 'backfill', QUEUE_FILE: path.join(run, 'queue.jsonl'), CAPTURE_OUT: path.join(run, 'out'),
      CAPTURE_STATE_DIR: path.join(run, 'state'), PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0' },
  });
  const [entry] = Object.values(JSON.parse(fs.readFileSync(path.join(run, 'state/captured-hosts.json'), 'utf8')));
  const paths = Object.fromEntries(Object.entries(entry.kinds).map(([name, url]) => [new URL(url).pathname, name]));
  assert.equal(Object.keys(paths).length, 11); // the home page it had, and 10 more
  assert.equal(paths['/'], 'home');
  assert.equal(paths['/about'], 'about');
  assert.equal(paths['/this-page-does-not-exist'], 'not-found');
  assert.equal(paths['/cart'], 'empty-cart');
  // the three product addresses share a layout: one is kept
  assert.equal(Object.keys(paths).filter((p) => p.startsWith('/catalog/')).length, 1);
  assert.deepEqual(Object.keys(entry.layouts).sort(), Object.keys(entry.kinds).sort());
  // the free choice is 10 more pages in all: the site had 1, took 10, and is closed though more was left
  assert.deepEqual([entry.complete, entry.closedBy, entry.deepenFrom], [true, 'free-allowance', 1]);

  const names = Object.values(paths);
  assert.equal(new Set(names).size, 11);
  const { shots } = usableShots(path.join(run, 'out'));
  assert.equal(shots.length, 20);
  const notFound = shots.filter(({ record }) => record.pageKind === 'not-found').map(({ record }) => [record.status, record.emptyPage]);
  assert.deepEqual(notFound, [[404, 'not-found'], [404, 'not-found']]);
  // the gallery lists a page by its title: the empty pages are named for what they are, the others keep theirs
  const titles = Object.fromEntries(shots.map(({ record }) => [record.pageKind, pageTitleOf(record)]));
  assert.deepEqual([titles['not-found'], titles['empty-cart'], titles.about], ['404 Not Found', 'Empty cart', 'หน้า']);
  // Intent (THUL-33 part 2): the visit reads the words that name a page and its site, and opens no page more for it.
  // The menu words of a page are those of the link that led to it; the home page's own names are kept on the site.
  const { sites, results } = JSON.parse(fs.readFileSync(path.join(run, 'out/results.json'), 'utf8'));
  assert.deepEqual(sites[0].homeReading.siteNames, {
    ogSiteName: 'Fixture Shop', applicationName: 'Fixture App', jsonLdName: 'ร้านฟิกซ์เจอร์ จำกัด', jsonLdAlternateName: ['Fixture Shop Co., Ltd.', 'FXS'],
  });
  const menuOf = (pathname) => results.find((record) => new URL(record.url).pathname === pathname && record.viewport === 'desktop')?.menu;
  assert.equal(menuOf('/about'), 'เกี่ยวกับเรา');
  assert.equal(menuOf('/cart'), 'ตะกร้า');
  assert.equal(menuOf('/this-page-does-not-exist'), undefined);
  // the forms are passed over for good
  assert.deepEqual(entry.tried.map((key) => key.slice(key.indexOf('/'))).filter((p) => /^\/[hij]\//.test(p)),
    ['/h/signup', '/i/claim', '/j/quote']);
});

// Intent: the order of rounds counts the layouts left to try, not the addresses (THUL-16 review): a thousand addresses of one
// shape are the 2 pages the chooser may open of it.
test('layouts left counts the tries each shape has left, not the addresses', () => {
  const chooser = createPageChooser('https://x.co.th/', []);
  for (let i = 0; i < 1000; i++) chooser.add(`https://x.co.th/news/article-${i}`, 3);
  chooser.add('https://x.co.th/about/team', 3);
  assert.equal(chooser.left(), 3, '2 of the news shape and 1 of the about shape');
  chooser.next();
  chooser.next();
  assert.ok(chooser.left() >= 1);
});

// Intent: an address the site already has (a redirect's second address) must not use up one of the two tries of its
// shape before it is passed over (THUL-16 review).
test('an address the caller skips uses no try of its shape', () => {
  const chooser = createPageChooser('https://x.co.th/', []);
  for (const n of [1, 2, 3]) chooser.add(`https://x.co.th/news/article-${n}`, 3);
  const known = (url) => url.endsWith('article-1');
  assert.equal(chooser.left(known), 2);
  const offered = [chooser.next(known), chooser.next(known), chooser.next(known)];
  assert.deepEqual(offered.filter(Boolean).sort(), ['https://x.co.th/news/article-2', 'https://x.co.th/news/article-3']);
  assert.equal(chooser.left(known), 0);
});
