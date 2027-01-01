// What one page capture keeps. Intent: the captain's report of empty page shots and the approved fixes: grow an inner
// scroller only when the document does not scroll and the scroller is on screen, keep no blank shot, give each page one
// time limit, and skip a page whose final address the site already has at that size.
// Intent of the load error test: the first trial on GitHub published kapook.com's desktop home as Next.js's built-in error
// screen ("This page couldn’t load", Reload and Back), served with status 200; it is not to be kept, and is to be tried again.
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
import { addressKey, capture, classifyBlock } from '../collector/page-capture.mjs';
import { jpegSize } from '../src/capture-ingest.mjs';
import './support/fast-collector.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = path.join(REPO, 'tests/fixtures/pages');
const page = (name) => fs.readFileSync(path.join(PAGES, name), 'utf8');
const WORDS = 'ข้อมูลผลิตภัณฑ์และบริการสำหรับลูกค้า '.repeat(12);
const html = (body) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>หน้า</title>${body}`;
const content = (heading) => html(`<h1>${heading}</h1>${`<p>${WORDS}</p>`.repeat(6)}`);

const ROUTES = {
  '/slide-menu': () => page('slide-menu.html'),
  '/app-shell': () => page('app-shell.html'),
  '/next-error-after-scroll': () => page('next-error-after-scroll.html'),
  '/parked-panel': () => page('parked-panel.html'),
  // words in the document, none of them drawn
  '/blank': () => html(`<p style="visibility:hidden">${WORDS}</p>`),
  '/': () => html(`<header><nav><a href="/about">เกี่ยวกับเรา</a> <a href="/contact">ติดต่อเรา</a></nav></header>${`<p>${WORDS}</p>`.repeat(6)}`),
  // Issue #115: rmutt.ac.th draws its security check in a frame; the document around it holds no words.
  '/framed-check': () => html('<iframe src="/check-frame"></iframe>'),
  '/check-frame': () => html('<h1>Additional security check is required</h1><p>Please solve the CAPTCHA to continue.</p>'),
  '/about': () => content('เกี่ยวกับเรา'),
  // Issue #121: grabshopth.com and disaster.go.th open on a cover with one enter control; the home page is behind it.
  '/cover-link': () => html('<img alt="" width="300" height="200"><a href="/cover-home">เข้าสู่เว็บไซต์</a>'),
  '/cover-button': () => html('<button class="btnGoSite" onclick="location.href=\'/cover-home\'">เข้าสู่เว็บไซต์</button>'),
  '/cover-member': () => html('<a href="/login">เข้าสู่เว็บไซต์</a>'),
  '/cover-age': () => html('<p>ผู้ที่มีอายุต่ำกว่า 18 ปี ไม่อนุญาตให้เข้าชม</p><a href="/cover-home">เข้าสู่เว็บไซต์</a>'),
  '/cover-other-host': () => html(`<a href="${origin.replace('127.0.0.1', 'localhost')}/cover-home">เข้าสู่เว็บไซต์</a>`),
  '/cover-two-steps': () => html('<a href="/cover-link">เข้าสู่เว็บไซต์</a>'),
  '/cover-home': () => html(`<header><nav><a href="/about">เกี่ยวกับเรา</a></nav></header>${`<p>${WORDS}</p>`.repeat(6)}`),
  // Issue #115: rmutt.ac.th's Imperva answers the stylesheet request with its security check page, status 200
  '/styled': () => html(`<link rel="stylesheet" href="/site.css">${`<p>${WORDS}</p>`.repeat(6)}`),
  '/site.css': () => 'p { color: #123; }',
  '/css-is-check-page': () => html(`<link rel="stylesheet" href="/check.css">${`<p>${WORDS}</p>`.repeat(6)}`),
  '/check.css': () => html('<h1>Additional security check is required</h1>'),
  '/forbidden.css': () => 'p { color: red; }',
  '/css-forbidden': () => html(`<link rel="stylesheet" href="/forbidden.css">${`<p>${WORDS}</p>`.repeat(6)}`),
  '/font-css-elsewhere': () => html(`<link rel="stylesheet" href="http://localhost:${new URL(origin).port}/forbidden.css">${`<p>${WORDS}</p>`.repeat(6)}`),
  // Issue #128: fsmartcapital.co.th lets stylesheets load from its own address only, and serves them from a subdomain
  '/css-blocked-by-policy': () => html(`<link rel="stylesheet" href="http://static.localhost:${new URL(origin).port}/site.css">${`<p>${WORDS}</p>`.repeat(6)}`),
  // Issue #135: bru.ac.th links one icon-font stylesheet left behind by a plugin that answers 404 to everyone
  '/css-one-missing': () => html(`<link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/missing.css">${`<p>${WORDS}</p>`.repeat(6)}`),
  '/css-all-missing': () => html(`<link rel="stylesheet" href="/missing.css"><link rel="stylesheet" href="/gone.css">${`<p>${WORDS}</p>`.repeat(6)}`),
  '/missing.css': () => 'p { color: red; }',
  '/gone.css': () => 'p { color: red; }',
};
const STATUS = { '/forbidden.css': 403, '/missing.css': 404, '/gone.css': 410 };
const HEADERS = { '/css-blocked-by-policy': { 'content-security-policy': "style-src 'self' 'unsafe-inline'" } };
const CSS = new Set(['/site.css']);

let server;
let origin;
let browser;
let dir;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'page-capture-'));
  server = http.createServer((req, res) => {
    if (req.url === '/never-answers') return;
    if (req.url === '/contact') { res.writeHead(302, { location: '/about' }); return res.end(); }
    const route = ROUTES[req.url];
    if (!route) { res.writeHead(404); return res.end(); }
    res.writeHead(STATUS[req.url] ?? 200, { 'content-type': CSS.has(req.url) ? 'text/css' : 'text/html; charset=utf-8', ...HEADERS[req.url] });
    res.end(route());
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

const take = (url, viewport, kind, options = {}) => capture(browser, origin + url, viewport, kind, { shotsDir: dir, ...options });
const shotOf = (kind, viewport) => path.join(dir, `127.0.0.1__${kind}__${viewport}.jpg`);

test('a slide-out menu parked off screen stays closed, so the shot is the page as it looks', async () => {
  const record = await take('/slide-menu', 'mobile', 'about');
  assert.equal(record.unwrappedInnerScroller, 0);
  assert.equal(jpegSize(fs.readFileSync(shotOf('about', 'mobile'))).height, 885 * 2); // the document height, at 2x
  assert.deepEqual(record.blankSections, []);
});

// Intent: THUL-34's answer, a Thai home page for th.uptodown.com at both sizes. Its shot came out blank.
test('the close button of a menu parked beside the screen is not pressed', async () => {
  const record = await take('/parked-panel', 'mobile', 'news');
  assert.equal(record.shot, 'ok');
  assert.deepEqual(record.blankSections, []);
});

test('a page that scrolls inside a container on screen is grown to its full length', async () => {
  const record = await take('/app-shell', 'desktop', 'fund');
  assert.equal(record.shot, 'ok');
  assert.equal(jpegSize(fs.readFileSync(shotOf('fund', 'desktop'))).height, 12 * 333); // 300 px, 2 × 16 px padding, 1 px border
});

test('a blank shot is taken once more and then not kept', async () => {
  const record = await take('/blank', 'desktop', 'faq');
  assert.equal(record.retriedBlank, true);
  assert.equal(record.shot, 'blank');
  assert.equal(fs.existsSync(shotOf('faq', 'desktop')), false);
});

test('a page showing the Next.js error screen by the time it is shot is not kept, and counts as a load error to try again', async () => {
  const record = await take('/next-error-after-scroll', 'desktop', 'home');
  assert.equal(record.status, 200);
  assert.ok(record.textLen >= 200, `read in full first: ${record.textLen} characters`);
  assert.equal(record.shot, 'load-error');
  assert.equal(record.loadError, 'Next.js error page');
  assert.equal(fs.existsSync(shotOf('home', 'desktop')), false);
  assert.equal(classifyBlock(record), 'transient');
});

// Intent: THUL-65. rmutt.ac.th was published with no CSS because its stylesheet request met Imperva's check; that is a refusal like THUL-30's.
test('a page whose stylesheet is answered by a security check page is not shot, and counts as denied', async () => {
  const record = await take('/css-is-check-page', 'desktop', 'home');
  assert.equal(record.status, 200);
  assert.match(record.cssFailed, /check\.css: text\/html, not CSS/);
  assert.equal(record.shot, 'css-failed');
  assert.equal(fs.existsSync(shotOf('home', 'desktop')), false);
  assert.equal(classifyBlock(record), 'denied');
});

test('a page whose stylesheet answers 403 is not shot, and counts as denied', async () => {
  const record = await take('/css-forbidden', 'mobile', 'home');
  assert.match(record.cssFailed, /HTTP 403/);
  assert.equal(record.shot, 'css-failed');
  assert.equal(fs.existsSync(shotOf('home', 'mobile')), false);
  assert.equal(classifyBlock(record), 'denied');
});

// Intent: issue #128. fsmartcapital.co.th was published with no CSS because its own policy blocks its stylesheets.
test('a page whose own policy blocks the stylesheet it serves from a subdomain is not shot, and counts as denied', async () => {
  const record = await capture(browser, `http://localhost:${new URL(origin).port}/css-blocked-by-policy`, 'desktop', 'home', { shotsDir: dir });
  assert.equal(record.status, 200);
  assert.match(record.cssFailed, /^http:\/\/static\.localhost:\d+\/site\.css: csp$/);
  assert.equal(record.shot, 'css-failed');
  assert.equal(fs.existsSync(path.join(dir, 'localhost__home__desktop.jpg')), false);
  assert.equal(classifyBlock(record), 'denied');
});

test('a page whose stylesheet loads is shot, and so is one whose failed stylesheet comes from another host', async () => {
  const styled = await take('/styled', 'desktop', 'fund');
  assert.equal(styled.cssFailed, undefined);
  assert.equal(styled.shot, 'ok');
  const elsewhere = await take('/font-css-elsewhere', 'desktop', 'news');
  assert.equal(elsewhere.cssFailed, undefined);
  assert.equal(elsewhere.shot, 'ok');
});

test('a page with one missing own stylesheet among stylesheets that load is shot, and is not denied', async () => {
  const record = await take('/css-one-missing', 'desktop', 'home');
  assert.equal(record.cssFailed, undefined);
  assert.deepEqual(record.cssMissing, [`${origin}/missing.css: HTTP 404`]);
  assert.equal(record.shot, 'ok');
  assert.notEqual(classifyBlock(record), 'denied');
});

test('a page whose every own stylesheet is missing is not shot, and counts as denied', async () => {
  const record = await take('/css-all-missing', 'mobile', 'home');
  assert.match(record.cssFailed, /HTTP (404|410)/);
  assert.equal(record.shot, 'css-failed');
  assert.equal(fs.existsSync(shotOf('home', 'mobile')), false);
  assert.equal(classifyBlock(record), 'denied');
});

test('a page that hangs ends at its time limit', async () => {
  const record = await take('/never-answers', 'desktop', 'news', { timeLimitMs: 2000 });
  assert.equal(record.error, 'page time limit: 2s');
  assert.ok(record.msTotal < 15_000, `${record.msTotal} ms`);
});

test('a page that ends up at an address already taken is not shot again', async () => {
  const record = await take('/contact', 'desktop', 'contact', { seen: new Set([addressKey(`${origin}/about`)]) });
  assert.equal(record.shot, 'duplicate');
  assert.equal(fs.existsSync(shotOf('contact', 'desktop')), false);
});

test('a collector run takes a redirected twin once, and takes no probe or second shot of any page', async () => {
  const run = path.join(dir, 'run');
  fs.mkdirSync(run);
  fs.writeFileSync(path.join(run, 'queue.jsonl'), `${origin}/\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(run, 'queue.jsonl'), past, past); // the collector waits out a queue still being written
  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, MODE: 'new', QUEUE_FILE: path.join(run, 'queue.jsonl'), CAPTURE_OUT: path.join(run, 'out'),
      CAPTURE_STATE_DIR: path.join(run, 'state'), PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0', SITE_EDITIONS: '/dev/null' },
  });
  const { results } = JSON.parse(fs.readFileSync(path.join(run, 'out/results.json'), 'utf8'));
  assert.deepEqual(results.map((r) => `${r.pageKind} ${r.viewport} ${r.shot}`), [
    'home desktop ok', 'home mobile ok',
    'contact desktop ok', 'contact mobile ok',
    // /contact ended on /about, so /about is known and is not loaded at all; the server's bare 404 is not a designed page
    'not-found desktop blocked',
  ]);
  assert.deepEqual(fs.readdirSync(path.join(run, 'out/shots')).sort(), [
    '127.0.0.1__contact__desktop.jpg', '127.0.0.1__contact__mobile.jpg',
    '127.0.0.1__home__desktop.jpg', '127.0.0.1__home__mobile.jpg',
  ]);
  const ledger = JSON.parse(fs.readFileSync(path.join(run, 'state/captured-hosts.json'), 'utf8'));
  const [entry] = Object.values(ledger);
  assert.deepEqual(Object.keys(entry.kinds).sort(), ['contact', 'home']);
  assert.deepEqual(entry.addresses.mobile.map((url) => new URL(url).pathname), ['/', '/about']);
});

test('a security check drawn in a frame is a refusal, not thin content', async () => {
  const r = await take('/framed-check', 'desktop', 'home');
  assert.match(r.blockText, /captcha/i);
  assert.equal(classifyBlock(r), 'denied');
});

// Intent (issue #121): a home page that is only a cover with an enter control is captured from the page behind it, by a link or
// by a button with no address, once, on the same host, under robots.txt, and never into a sign-in or age page.
const OPEN = [];
const enter = (url, options = {}) => take(url, 'desktop', 'home', { enterCover: OPEN, ...options });

test('a cover with an enter link is read from the page behind it, and its links are the home page\'s', async () => {
  const r = await enter('/cover-link', { collectLinks: true });
  assert.equal(r.finalUrl, `${origin}/cover-home`);
  assert.ok(r.textLen >= 200, `${r.textLen} characters`);
  assert.equal(r.shot, 'ok');
  assert.equal(classifyBlock(r), null);
  assert.equal(r.cover.control, 'เข้าสู่เว็บไซต์');
  assert.deepEqual(r.links.map((l) => l.text), ['เกี่ยวกับเรา']);
});

test('a cover whose enter control is a button with no address is pressed once', async () => {
  const r = await enter('/cover-button');
  assert.equal(r.finalUrl, `${origin}/cover-home`);
  assert.equal(classifyBlock(r), null);
});

test('without the cover option a cover is still thin', async () => {
  assert.equal(classifyBlock(await take('/cover-link', 'desktop', 'home')), 'thin');
});

test('an age gate is not entered, whatever its button says', async () => {
  const r = await enter('/cover-age');
  assert.equal(r.finalUrl, `${origin}/cover-age`);
  assert.equal(r.cover, undefined);
  assert.equal(classifyBlock(r), 'thin');
});

test('a cover is entered once: a second cover behind it stays thin', async () => {
  const r = await enter('/cover-two-steps');
  assert.equal(r.finalUrl, `${origin}/cover-link`);
  assert.equal(classifyBlock(r), 'thin');
});

for (const [name, url, options, why] of [
  ['an enter link into a sign-in page', '/cover-member', {}, /not allowed/],
  ['an enter link to another host', '/cover-other-host', {}, /not allowed/],
  ['an enter link robots.txt disallows', '/cover-link', { enterCover: [{ allow: false, val: '/cover-home' }] }, /not allowed/],
  ['an enter button whose press leads to a page robots.txt disallows', '/cover-button', { enterCover: [{ allow: false, val: '/cover-home' }] }, /no page we may open/],
]) {
  test(`${name} is not entered: the page stays thin and has no shot`, async () => {
    const r = await enter(url, options);
    assert.match(r.cover?.refused ?? 'no cover reading', why);
    assert.equal(r.finalUrl, `${origin}${url}`);
    assert.equal(classifyBlock(r), 'thin');
    assert.equal(r.shot, 'blocked');
  });
}

test('a collector run captures a cover site from the page behind it at both sizes, and picks its pages from there', async () => {
  const site = http.createServer((req, res) => {
    const path_ = req.url.split('?')[0];
    const pages = {
      '/': html('<a href="/home/">เข้าสู่เว็บไซต์</a>'),
      '/home/': html(`<header><nav><a href="/contact">ติดต่อเรา</a></nav></header>${`<p>${WORDS}</p>`.repeat(6)}`),
      '/contact': content('ติดต่อเรา'),
    };
    if (!pages[path_]) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(pages[path_]);
  });
  await new Promise((done) => site.listen(0, '127.0.0.1', done));
  const run = fs.mkdtempSync(path.join(dir, 'cover-run-'));
  try {
    fs.writeFileSync(path.join(run, 'queue.jsonl'), `http://127.0.0.1:${site.address().port}/\n`);
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(run, 'queue.jsonl'), past, past);
    await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
      env: { ...process.env, MODE: 'new', QUEUE_FILE: path.join(run, 'queue.jsonl'), CAPTURE_OUT: path.join(run, 'out'),
        CAPTURE_STATE_DIR: path.join(run, 'state'), PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0', SITE_EDITIONS: '/dev/null' },
    });
    const { results } = JSON.parse(fs.readFileSync(path.join(run, 'out/results.json'), 'utf8'));
    assert.deepEqual(results.slice(0, 4).map((r) => `${r.pageKind} ${r.viewport} ${r.shot} ${new URL(r.finalUrl).pathname}`), [
      'home desktop ok /home/', 'home mobile ok /home/', 'contact desktop ok /contact', 'contact mobile ok /contact',
    ]);
    assert.equal(fs.existsSync(path.join(run, 'state/hard-fails.json')), false);
  } finally { site.closeAllConnections(); site.close(); }
});

// Intent (issue #146): a link whose address cannot be read stops no run, and a link drawn in SVG is followed like any other.
// dmc.tv's /temple page draws its map of provinces in SVG, whose links' href is an SVGAnimatedString; a space typed into
// a host comes back from the browser as an address Node refuses.
test('a collector run goes on past a link it cannot read, and follows a link drawn in SVG', async () => {
  const site = http.createServer((req, res) => {
    const pages = {
      '/': html(`<header><nav><a href="/temple">วัดทั่วไทย</a></nav></header>${`<p>${WORDS}</p>`.repeat(6)}`),
      '/temple': html(`<h1>วัดทั่วไทย</h1>${`<p>${WORDS}</p>`.repeat(6)}<a href="http://www.example .co.th/">ลิงก์ที่พิมพ์ผิด</a>`
        + '<svg width="300" height="80"><a href="/temple/province/10?year=2569"><text x="10" y="40">กรุงเทพมหานคร</text></a></svg>'),
      '/temple/province/10?year=2569': html(`<header><h1>วัดในกรุงเทพมหานคร</h1></header><ul>${`<li>${WORDS}</li>`.repeat(8)}</ul>`),
    };
    if (!pages[req.url]) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(pages[req.url]);
  });
  await new Promise((done) => site.listen(0, '127.0.0.1', done));
  const run = fs.mkdtempSync(path.join(dir, 'svg-run-'));
  try {
    fs.writeFileSync(path.join(run, 'queue.jsonl'), `http://127.0.0.1:${site.address().port}/\n`);
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(run, 'queue.jsonl'), past, past);
    const exitCode = await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
      env: { ...process.env, MODE: 'new', QUEUE_FILE: path.join(run, 'queue.jsonl'), CAPTURE_OUT: path.join(run, 'out'),
        CAPTURE_STATE_DIR: path.join(run, 'state'), PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0', SITE_EDITIONS: '/dev/null' },
    }).then(() => 0, (error) => error.code);
    const record = JSON.parse(fs.readFileSync(path.join(run, 'state/last-run.json'), 'utf8'));
    assert.equal(record.stopReason, null);
    assert.equal(exitCode, 0);
    const { results } = JSON.parse(fs.readFileSync(path.join(run, 'out/results.json'), 'utf8'));
    const opened = results.map((r) => `${r.viewport} ${new URL(r.finalUrl).pathname}`);
    for (const page of ['desktop /temple', 'mobile /temple', 'desktop /temple/province/10']) assert.ok(opened.includes(page), `${page} not in ${opened.join(', ')}`);
  } finally { site.closeAllConnections(); site.close(); }
});

// Intent: a capture ends inside the time its caller gives it, opening and closing its browser context included (THUL-16 review,
// the 36-minute daily budget). A context that is slow to open or to close must not carry the capture past that time.
test('a capture whose context opens and closes slowly still ends inside its time limit', async () => {
  const slow = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const opens = { ctx: null };
  const browser = {
    newContext: async () => { await slow(600); opens.ctx = { close: () => slow(5000), addInitScript: () => slow(60_000), on() {} }; return opens.ctx; },
  };
  const started = Date.now();
  const record = await capture(browser, 'http://127.0.0.1:9/', 'desktop', 'home', { timeLimitMs: 1000 });
  const took = Date.now() - started;
  assert.match(record.error, /page time limit/);
  assert.ok(took < 1500, `the capture took ${took} ms for a limit of 1000 ms`);
});

test('a capture whose context never opens ends at its time limit with an error', async () => {
  const browser = { newContext: () => new Promise(() => {}) };
  const started = Date.now();
  const record = await capture(browser, 'http://127.0.0.1:9/', 'mobile', 'home', { timeLimitMs: 500 });
  assert.match(record.error, /page time limit/);
  assert.ok(Date.now() - started < 1200);
});

// Intent: the review of THUL-16 keeps what scheduled runs do before deepening is agreed. Without a time limit from the caller,
// the 90 seconds count from the opened context, as before; with one, the whole capture, opening included, is inside it.
test('the 90 seconds of a capture with no limit given start when its context is open, and a given limit counts from the start', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  const browserWith = () => ({
    newContext: () => new Promise((open) => setTimeout(() => open({ addInitScript: () => new Promise(() => {}), close: async () => {}, on() {} }), 5000)),
  });
  const run = (opts) => {
    let result = null;
    capture(browserWith(), 'http://127.0.0.1:9/', 'desktop', 'home', opts).then((record) => { result = record; });
    return () => result;
  };
  const unlimited = run({});
  const limited = run({ timeLimitMs: 90_000 });
  t.mock.timers.tick(5000); await flush();
  t.mock.timers.tick(86_000); await flush(); // 91 s after the start
  assert.equal(unlimited(), null, 'the limit counted the time the context took to open');
  assert.match(limited()?.error ?? '', /page time limit: 90s/);
  t.mock.timers.tick(5000); await flush(); // 96 s: 90 s after the context opened
  assert.match(unlimited()?.error ?? '', /page time limit: 90s/);
});
