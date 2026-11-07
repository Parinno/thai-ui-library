// Product icons at their boundaries: picking from HTML and manifests, normalizing bytes, fetching from a local site,
// filling and publishing. Uses its own test database and a local HTTP server; never the network.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { freshTestStore } from './support/test-store.mjs';
import { readHeadLinks, readManifestIcons, largestDeclaredSize } from '../src/icon-picker.mjs';
import { normalizeIcon, IconUnusableError } from '../src/icon-normalizer.mjs';
import { createIconFetcher, IconFetchError } from '../src/icon-fetcher.mjs';
import { fillProductIcons, iconKeyOf } from '../src/product-icons.mjs';
import { buildLibrary } from '../src/library-publish.mjs';
import { createLocalFolderStorage } from '../src/storage.mjs';

const square = (size, color = { r: 200, g: 30, b: 30, alpha: 1 }) => sharp({ create: { width: size, height: size, channels: 4, background: color } });
const png = (size, color) => square(size, color).png().toBuffer();

// ---------- picking ----------

const HOME = 'https://shop.test/th/';
const HEAD = `<html><head>
  <link rel="icon" href="/favicon-32.png" sizes="32x32">
  <link rel="shortcut icon" href="/favicon.ico">
  <link rel="icon" type="image/svg+xml" href="/logo.svg">
  <link rel="apple-touch-icon" sizes="120x120" href="/apple-120.png">
  <link rel="apple-touch-icon-precomposed" sizes="180x180" href="/apple-180.png">
  <link rel="mask-icon" href="/mask.svg">
  <link rel="manifest" href="site.webmanifest">
</head><body><link rel="icon" href="/in-body.png"></body></html>`;

test('apple-touch-icons come first (largest), then SVG, then the largest <link rel=icon>', () => {
  const { icons, manifestUrl } = readHeadLinks(HEAD, HOME);
  assert.deepEqual(icons.map((icon) => icon.url), [
    'https://shop.test/apple-180.png', 'https://shop.test/apple-120.png',
    'https://shop.test/logo.svg', 'https://shop.test/favicon-32.png', 'https://shop.test/favicon.ico',
  ]);
  assert.deepEqual(icons.map((icon) => icon.source), ['apple-touch-icon', 'apple-touch-icon', 'link-icon', 'link-icon', 'link-icon']);
  assert.equal(manifestUrl, 'https://shop.test/th/site.webmanifest', 'relative to the page');
});

test('a <base href> moves relative links; links outside the head and mask icons are ignored', () => {
  const { icons } = readHeadLinks('<head><base href="https://cdn.test/a/"><link rel=icon href=i.png sizes=64x64></head>', HOME);
  assert.deepEqual(icons.map((icon) => icon.url), ['https://cdn.test/a/i.png']);
});

test('declared sizes: the largest of a list, "any" is scalable, nothing declared is null', () => {
  assert.equal(largestDeclaredSize('16x16 48x48 32x32'), 48);
  assert.equal(largestDeclaredSize('any'), Infinity);
  assert.equal(largestDeclaredSize(undefined), null);
});

test('manifest icons: SVG first, then largest, with URLs relative to the manifest', () => {
  const icons = readManifestIcons({ icons: [
    { src: 'i/192.png', sizes: '192x192', type: 'image/png' },
    { src: 'i/512.png', sizes: '512x512' },
    { src: 'i/logo.svg', sizes: 'any', type: 'image/svg+xml' },
    { sizes: '64x64' },
  ] }, 'https://shop.test/th/site.webmanifest');
  assert.deepEqual(icons.map((icon) => icon.url), ['https://shop.test/th/i/logo.svg', 'https://shop.test/th/i/512.png', 'https://shop.test/th/i/192.png']);
  assert.deepEqual(readManifestIcons({}, 'https://shop.test/m.json'), []);
});

// ---------- normalizing ----------

test('a large PNG shrinks to 256 px and keeps transparency; a small one is not enlarged', async () => {
  const big = await normalizeIcon(await png(600, { r: 0, g: 0, b: 0, alpha: 0.5 }));
  assert.equal(big.width, 256);
  const meta = await sharp(big.png).metadata();
  assert.equal(meta.format, 'png');
  assert.equal(meta.hasAlpha, true);
  const { channels } = await sharp(big.png).stats();
  assert.ok(channels[3].max < 255, 'half-transparent pixels stay half-transparent');
  const small = await normalizeIcon(await png(48));
  assert.deepEqual([small.width, small.height], [48, 48]);
});

test('JPEG and WebP become PNG; a wide image keeps its shape inside 256', async () => {
  const wide = await sharp({ create: { width: 800, height: 400, channels: 3, background: '#336699' } }).jpeg().toBuffer();
  const { png: out, width, height } = await normalizeIcon(wide);
  assert.deepEqual([width, height], [256, 128]);
  assert.equal((await sharp(out).metadata()).format, 'png');
  assert.equal((await sharp(await square(64).webp().toBuffer()).metadata()).format, 'webp');
  assert.equal((await normalizeIcon(await square(64).webp().toBuffer())).width, 64);
});

test('a small SVG is rasterized sharp at 256 px', async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><rect width="24" height="24" fill="#c00"/></svg>');
  const icon = await normalizeIcon(svg);
  assert.deepEqual([icon.width, icon.height, icon.wasSvg], [256, 256, true]);
  assert.equal((await sharp(icon.png).metadata()).format, 'png');
});

test('an SVG with script, an external file or an entity is refused', async () => {
  const wrap = (inner) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10">${inner}</svg>`);
  for (const inner of [
    '<script>alert(1)</script>',
    '<image href="file:///etc/hosts" width="10" height="10"/>',
    '<image xlink:href="https://evil.test/x.png" width="10" height="10"/>',
    '<rect style="fill:url(https://evil.test/p)" width="10" height="10"/>',
    '<foreignObject width="10" height="10"/>',
  ]) await assert.rejects(normalizeIcon(wrap(inner)), IconUnusableError, inner);
  await normalizeIcon(wrap('<linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient><rect fill="url(#g)" width="10" height="10"/>'));
});

function icoWith(entries) {
  const header = Buffer.alloc(6 + entries.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach(({ width, height, data }, index) => {
    const at = 6 + index * 16;
    header[at] = width; header[at + 1] = height; header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8); header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...entries.map((entry) => entry.data)]);
}

function bitmap32(size, [r, g, b, a]) {
  const dib = Buffer.alloc(40 + size * size * 4 + size * Math.ceil(size / 32) * 4);
  dib.writeUInt32LE(40, 0); dib.writeInt32LE(size, 4); dib.writeInt32LE(size * 2, 8); dib.writeUInt16LE(1, 12); dib.writeUInt16LE(32, 14);
  for (let i = 0; i < size * size; i++) dib.set([b, g, r, a], 40 + i * 4);
  return dib;
}

test('ICO: the largest image is used, whether it holds a PNG or a bitmap', async () => {
  const inside = await normalizeIcon(icoWith([{ width: 16, height: 16, data: await png(16) }, { width: 64, height: 64, data: await png(64) }]));
  assert.deepEqual([inside.width, inside.height], [64, 64]);

  const decoded = await normalizeIcon(icoWith([{ width: 8, height: 8, data: bitmap32(8, [10, 200, 30, 255]) }]));
  assert.deepEqual([decoded.width, decoded.height], [8, 8]);
  const { data } = await sharp(decoded.png).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([...data.subarray(0, 4)], [10, 200, 30, 255]);
});

test('bytes that are not an image, or are fully transparent, are refused', async () => {
  await assert.rejects(normalizeIcon(Buffer.from('<html>404</html>')), IconUnusableError);
  await assert.rejects(normalizeIcon(await png(64, { r: 0, g: 0, b: 0, alpha: 0 })), /fully transparent/);
});

// ---------- fetching from a local site ----------

let site;
let routes;
let hits;

before(async () => {
  site = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://x').pathname;
    hits.push({ pathname, userAgent: req.headers['user-agent'] });
    const route = routes[pathname];
    if (!route) return res.writeHead(404).end('not found');
    res.writeHead(route.status ?? 200, { 'content-type': route.type ?? 'application/octet-stream' }).end(route.body);
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
});
after(() => site.close());

const siteUrl = (pathname = '/') => `http://127.0.0.1:${site.address().port}${pathname}`;
const fetchIcon = createIconFetcher({ pauseMs: 0 });
const page = (head) => ({ type: 'text/html', body: `<html><head>${head}</head></html>` });

test('takes the apple-touch-icon, sends the collector user agent, and asks robots.txt first', async () => {
  routes = { '/': page('<link rel="apple-touch-icon" sizes="180x180" href="/a.png"><link rel="icon" href="/f.png" sizes="16x16">'), '/a.png': { body: await png(180) }, '/f.png': { body: await png(16) } };
  hits = [];
  const icon = await fetchIcon(siteUrl());
  assert.deepEqual([icon.source, icon.width, icon.height], ['apple-touch-icon', 180, 180]);
  assert.equal(hits[0].pathname, '/robots.txt');
  assert.ok(hits.every((hit) => /Chrome\/\d+/.test(hit.userAgent)));
  assert.ok(!hits.some((hit) => hit.pathname === '/f.png'), 'stops once an icon is big enough');
});

test('a link icon under 128 px is passed over for a bigger manifest icon, then favicon.ico as the last resort', async () => {
  routes = {
    '/': page('<link rel="icon" href="/f.png"><link rel="manifest" href="/m.json">'),
    '/f.png': { body: await png(32) },
    '/m.json': { type: 'application/json', body: JSON.stringify({ icons: [{ src: '/192.png', sizes: '192x192' }] }) },
    '/192.png': { body: await png(192) },
  };
  assert.equal((await fetchIcon(siteUrl())).source, 'manifest');

  routes = { '/': page(''), '/favicon.ico': { body: icoWith([{ width: 32, height: 32, data: await png(32) }]) } };
  const last = await fetchIcon(siteUrl());
  assert.deepEqual([last.source, last.width], ['favicon.ico', 32]);
});

test('with only small icons, the largest one is kept', async () => {
  routes = { '/': page('<link rel="icon" href="/a.png" sizes="16x16"><link rel="icon" href="/b.png" sizes="32x32">'), '/a.png': { body: await png(16) }, '/b.png': { body: await png(48) } };
  assert.equal((await fetchIcon(siteUrl())).width, 48);
});

test('robots.txt that disallows the home page: nothing from the page is read', async () => {
  routes = { '/robots.txt': { type: 'text/plain', body: 'User-agent: *\nDisallow: /' }, '/': page('<link rel="icon" href="/a.png">'), '/a.png': { body: await png(200) } };
  hits = [];
  await assert.rejects(fetchIcon(siteUrl()), (error) => error instanceof IconFetchError && error.kind === 'none-found' && /robots\.txt/.test(error.message));
  assert.deepEqual(hits.map((hit) => hit.pathname), ['/robots.txt']);
});

test('a 403 on the home page is "blocked" and nothing else is requested', async () => {
  routes = { '/': { status: 403, body: 'no' }, '/favicon.ico': { body: await png(64) } };
  hits = [];
  await assert.rejects(fetchIcon(siteUrl()), (error) => error.kind === 'blocked');
  assert.ok(!hits.some((hit) => hit.pathname === '/favicon.ico'));
});

test('no icon anywhere says so; an unreachable site is "unreachable"', async () => {
  routes = { '/': page('<title>hi</title>') };
  await assert.rejects(fetchIcon(siteUrl()), (error) => error.kind === 'none-found');
  await assert.rejects(fetchIcon('http://127.0.0.1:1/'), (error) => error.kind === 'none-found' || error.kind === 'unreachable');
});

// ---------- filling and publishing ----------

let store;
let storeDir;
before(async () => {
  store = await freshTestStore();
  storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-icons-'));
  fs.writeFileSync(path.join(storeDir, 'library.json'), JSON.stringify({ products: [
    { id: 'a.test', name: 'A', domain: 'a.test', category: null }, { id: 'b.test', name: 'B', domain: 'b.test', category: null }, { id: 'gone.test', name: 'G', domain: 'gone.test', category: null },
  ], flavors: [], screens: [{ productId: 'a.test', pageUrl: 'https://www.a.test/th/about' }] }));
});
after(async () => {
  await store?.close();
  fs.rmSync(storeDir, { recursive: true, force: true });
});

test('fills missing icons, records failures without stopping, and fetches nothing twice', async () => {
  const asked = [];
  const fetchFake = async (url) => {
    asked.push(url);
    if (url.includes('b.test')) throw new IconFetchError('blocked', 'b.test answered 403');
    return { png: await png(100), width: 100, height: 100, source: 'apple-touch-icon', sourceUrl: `${url}a.png` };
  };
  const options = { db: store.db, iconStorage: createLocalFolderStorage(storeDir), storeDir, blocklist: new Set(['gone.test']), fetchIcon: fetchFake };

  const first = await fillProductIcons(options);
  assert.deepEqual(asked, ['https://www.a.test/', 'https://b.test/'], 'asks the host the pages were captured on; blocklisted gone.test is never asked');
  assert.equal(first.added[0].domain, 'a.test');
  assert.deepEqual(first.failed, [{ domain: 'b.test', failure: 'blocked: b.test answered 403' }]);
  assert.ok(fs.existsSync(path.join(storeDir, first.added[0].key)));
  assert.equal(first.added[0].key, iconKeyOf(await png(100)));

  asked.length = 0;
  const second = await fillProductIcons(options);
  assert.deepEqual(asked, ['https://b.test/'], 'only the Product without an icon is tried again');
  assert.equal(second.kept, 1);

  asked.length = 0;
  await fillProductIcons({ ...options, refresh: true });
  assert.deepEqual(asked, ['https://www.a.test/', 'https://b.test/']);

  const { rows } = await store.db.query('SELECT domain, icon_key IS NOT NULL AS has_icon, failure FROM product_icon ORDER BY domain');
  assert.deepEqual(rows, [{ domain: 'a.test', has_icon: true, failure: null }, { domain: 'b.test', has_icon: false, failure: 'blocked: b.test answered 403' }]);
});

test('a lost icon file is fetched again', async () => {
  const [{ icon_key: key }] = (await store.db.query(`SELECT icon_key FROM product_icon WHERE domain = 'a.test'`)).rows;
  fs.rmSync(path.join(storeDir, key));
  let asked = 0;
  await fillProductIcons({ db: store.db, iconStorage: createLocalFolderStorage(storeDir), storeDir, blocklist: new Set(), fetchIcon: async (url) => { asked++; if (url.includes('a.test')) return { png: await png(100), width: 100, height: 100, source: 'x', sourceUrl: 'x' }; throw new IconFetchError('none-found', 'no icon found'); } });
  assert.equal(asked >= 1, true);
  assert.ok(fs.existsSync(path.join(storeDir, key)));
});

test('publishing: every Product gets iconKey (null without one) and the size only when there is an icon', () => {
  const key = 'images/icons/abc.png';
  const existing = { products: [
    { id: 'a.test', name: 'A', domain: 'a.test', category: null, iconKey: 'images/icons/stale.png', iconWidth: 9, iconHeight: 9 },
    { id: 'b.test', name: 'B', domain: 'b.test', category: null },
    { id: 'c.test', name: 'C', domain: 'c.test', category: null },
  ], flavors: [], screens: [] };
  const icons = new Map([['a.test', { key, width: 100, height: 90 }], ['c.test', { key: 'images/icons/missing.png', width: 1, height: 1 }]]);
  const { products } = buildLibrary(existing, [], { icons, storeHas: (k) => k === key });
  assert.deepEqual(products, [
    { id: 'a.test', name: 'A', domain: 'a.test', category: null, iconKey: key, iconWidth: 100, iconHeight: 90 },
    { id: 'b.test', name: 'B', domain: 'b.test', category: null, iconKey: null },
    { id: 'c.test', name: 'C', domain: 'c.test', category: null, iconKey: null },
  ]);
});
