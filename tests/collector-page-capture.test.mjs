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
};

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
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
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
    // the other size of a page already taken is not loaded; the server's bare 404 is not a designed page
    'about desktop duplicate', 'not-found desktop blocked',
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
