// Readers keep working after the local published folder is renamed away.
// The stand-in for B2 records every call. Image bytes are not fetched per key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { B2CapExceededError, md5Of } from '../src/storage.mjs';
import { publishLibrary, PUBLISHED_BY } from '../src/library-publish.mjs';
import { fillProductIcons } from '../src/product-icons.mjs';
import { IconFetchError } from '../src/icon-fetcher.mjs';
import { iconStorageWithCatalog, listingMissesLibrary, openPublishedRead } from '../src/published-catalog.mjs';
import { uploadPublishedStore } from '../src/published-store-upload.mjs';
import { cleanupLocalCopies } from '../src/local-cleanup.mjs';
import { readCdnImage } from '../src/cdn-image.mjs';
import { createRemoteLibrary } from '../src/remote-published.mjs';
import { createLibrarySource, readImage } from '../src/mcp-server.mjs';

const sha = (char) => char.repeat(64);
const keyFull = `images/full/${sha('a')}.jpg`;
const keyPublic = `images/public/${sha('b')}.jpg`;
const sampleFull = `images/full/${sha('d')}.jpg`;
const samplePublic = `images/public/${sha('e')}.jpg`;
const iconKey = `images/icons/${sha('c')}.png`;

const prior = {
  sample: true,
  sampleNote: 'sample',
  generatedAt: '2026-11-07T00:00:00Z',
  products: [
    { id: 'old.test', name: 'Old', domain: 'old.test', category: null, iconKey, iconWidth: 32, iconHeight: 32 },
    { id: 'new.test', name: 'New', domain: 'new.test', category: null },
  ],
  flavors: [{ id: 'fund-list', name: 'fund list', nameTh: null }],
  screens: [{
    id: 'old.test__home__desktop__t0', productId: 'old.test', flavor: 'fund-list', viewport: 'desktop',
    pageUrl: 'https://old.test/', pageTitle: null, tileIndex: 0,
    versions: [{ id: 'v', capturedAt: '2026-11-06T00:00:00Z', blurState: 'done', imageKeyFull: sampleFull, imageKeyPublic: samplePublic, width: 1, height: 1 }],
  }],
};

const versionRow = {
  domain: 'new.test', product_name: 'New', category: null, url: 'https://www.new.test/home', viewport: 'desktop', tile_index: 0, version_id: 7,
  captured_at: new Date('2026-11-14T00:00:00Z'),
  capture: { pageKind: 'home', title: 'New', folder: 'f', file: 'x' },
  image_key_blurred: keyFull, image_key_public: keyPublic, faces_blurred: 0, width: 10, height: 10,
};

function fakeDb() {
  return {
    async query(sql) {
      const text = String(sql);
      if (text.includes('INSERT') || text.includes('UPDATE')) return { rows: [] };
      if (text.includes('product_icon')) return { rows: [{ domain: 'old.test', icon_key: iconKey, width: 32, height: 32 }] };
      if (text.includes('screen_version')) return { rows: [versionRow] };
      if (text.includes('section_check')) return { rows: [] };
      throw new Error(`unexpected query: ${text.slice(0, 140)}`);
    },
  };
}

function fakeStorage(bodies) {
  const objects = new Map(Object.entries(bodies).map(([key, text]) => [key, Buffer.from(text)]));
  const calls = [];
  return {
    calls,
    objects,
    async list() {
      calls.push('list');
      return [...objects].map(([key, bytes]) => ({ key, size: bytes.length, md5: md5Of(bytes) }));
    },
    async get(key) {
      calls.push(`get:${key}`);
      const bytes = objects.get(key);
      if (!bytes) throw Object.assign(new Error('missing'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
      return bytes;
    },
    async getObject(key) {
      calls.push(`getObject:${key}`);
      const bytes = objects.get(key);
      return bytes ? { bytes, etag: 'etag-1' } : null;
    },
    async head(key) {
      calls.push(`head:${key}`);
      return objects.has(key) ? { etag: 'etag-1' } : null;
    },
    async bucketBytes() {
      calls.push('bucket');
      return [...objects.values()].reduce((sum, bytes) => sum + bytes.length, 0);
    },
    async put(key, bytes) {
      calls.push(`put:${key}`);
      objects.set(key, Buffer.from(bytes));
    },
  };
}

test('publish, icons, upload and cleanup work after the local published folder is renamed away', async () => {
  const archive = fs.mkdtempSync(path.join(os.tmpdir(), 'published-sample-'));
  fs.mkdirSync(path.join(archive, 'images/full'), { recursive: true });
  fs.mkdirSync(path.join(archive, 'images/public'), { recursive: true });
  fs.mkdirSync(path.join(archive, 'images/icons'), { recursive: true });
  fs.writeFileSync(path.join(archive, 'library.json'), JSON.stringify(prior));
  fs.writeFileSync(path.join(archive, sampleFull), 'sample-full');
  fs.writeFileSync(path.join(archive, samplePublic), 'sample-public');
  fs.writeFileSync(path.join(archive, iconKey), 'icon');
  const gone = `${archive}-renamed`;
  fs.renameSync(archive, gone);
  assert.equal(fs.existsSync(archive), false);

  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'staging-'));
  fs.mkdirSync(path.join(staging, 'images/full'), { recursive: true });
  fs.mkdirSync(path.join(staging, 'images/public'), { recursive: true });
  fs.writeFileSync(path.join(staging, keyFull), 'new-full');
  fs.writeFileSync(path.join(staging, keyPublic), 'new-public');

  const storage = fakeStorage({
    'library.json': JSON.stringify(prior),
    [sampleFull]: 'sample-full',
    [samplePublic]: 'sample-public',
    [iconKey]: 'icon',
  });
  const opened = await openPublishedRead({ storage, storeDir: staging });
  assert.deepEqual(storage.calls, ['list', 'get:library.json']);
  assert.equal(opened.librarySource, 'b2');
  assert.equal(opened.existing.screens[0].id, 'old.test__home__desktop__t0');
  assert.equal(listingMissesLibrary(opened.existing, opened.listed, staging), false);

  const db = fakeDb();
  const asked = [];
  const icons = await fillProductIcons({
    db, iconStorage: iconStorageWithCatalog(staging, opened.listed), storeDir: staging, blocklist: new Set(),
    library: opened.existing, fetchIcon: async (url) => {
      asked.push(url);
      throw new IconFetchError('none-found', 'no icon');
    },
  });
  assert.equal(icons.kept, 1, 'the icon that exists only on B2 is not fetched again');
  assert.deepEqual(asked, ['https://www.new.test/']);
  assert.equal(fs.existsSync(path.join(staging, iconKey)), false);

  const published = await publishLibrary({
    db, storeDir: staging, blocklist: new Set(), remoteKeys: opened.listed, existing: opened.existing,
  });
  const library = JSON.parse(fs.readFileSync(path.join(staging, 'library.json'), 'utf8'));
  assert.equal(library.screens.some((screen) => screen.id === 'old.test__home__desktop__t0'), true);
  const ours = library.screens.filter((screen) => screen.publishedBy === PUBLISHED_BY);
  assert.equal(ours.length, 1);
  assert.equal(ours[0].versions[0].imageKeyFull, keyFull);
  assert.equal(library.products.find((product) => product.id === 'old.test').iconKey, iconKey);
  assert.equal(published.keptFromBefore, 1);
  assert.equal(fs.existsSync(path.join(gone, 'library.json')), true, 'the renamed folder is not written');

  const upload = await uploadPublishedStore({ storage, storeDir: staging, listed: opened.listed });
  assert.equal(upload.imagesUploaded, 2, 'only the new local files are sent');
  assert.equal(upload.libraryUploaded, true);
  assert.equal(storage.calls.filter((call) => call === 'list').length, 1);
  assert.deepEqual(storage.calls.filter((call) => call.startsWith('get')), ['get:library.json']);
  assert.equal(storage.calls.some((call) => call.startsWith('head:')), false);
  assert.equal(storage.calls.filter((call) => call.startsWith('getObject:')).length, 0);
  assert.ok(storage.objects.has(sampleFull), 'an object that was only on B2 is kept');

  const rawDir = fs.mkdtempSync(path.join(os.tmpdir(), 'raw-'));
  fs.mkdirSync(path.join(rawDir, 'raw'), { recursive: true });
  fs.writeFileSync(path.join(rawDir, 'raw/shot.jpg'), 'r'.repeat(40));
  const cleanup = await cleanupLocalCopies({
    db: { async query() { return { rows: [{ raw_key: 'raw/shot.jpg', blur_state: 'done', image_key_blurred: sampleFull, image_key_public: samplePublic }] }; } },
    bucket: storage, storageDir: rawDir, storeDir: staging, capturesDir: fs.mkdtempSync(path.join(os.tmpdir(), 'captures-')),
    runs: [], status: { runs: {} }, listed: opened.listed,
  });
  assert.equal(cleanup.raw.files, 1);
  assert.equal(fs.existsSync(path.join(rawDir, 'raw/shot.jpg')), false);
  assert.equal(storage.calls.filter((call) => call === 'list').length, 1, 'cleanup does not list again');

  fs.rmSync(gone, { recursive: true, force: true });
  fs.rmSync(staging, { recursive: true, force: true });
  fs.rmSync(rawDir, { recursive: true, force: true });
});

test('a cap error while listing does not download library.json', async () => {
  const storage = {
    async list() { throw new B2CapExceededError('daily cap'); },
    async get() { throw new Error('library.json must not be downloaded'); },
  };
  await assert.rejects(
    () => openPublishedRead({ storage, storeDir: fs.mkdtempSync(path.join(os.tmpdir(), 'stage-')) }),
    (error) => error.name === 'B2CapExceededError' && /not retrying/.test(error.message),
  );
});

test('publish writes nothing when B2 has images but no library and staging has none', async () => {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-'));
  const listed = new Map([[sampleFull, { key: sampleFull, size: 4 }]]);
  await assert.rejects(
    () => publishLibrary({ db: fakeDb(), storeDir: staging, blocklist: new Set(), remoteKeys: listed, existing: null }),
    /no library.json/,
  );
  assert.equal(fs.existsSync(path.join(staging, 'library.json')), false);
  fs.rmSync(staging, { recursive: true, force: true });
});

test('publish writes nothing when the listing does not contain the library and the local files are gone', async () => {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-'));
  const listed = new Map([['library.json', { key: 'library.json', size: 2 }]]);
  await assert.rejects(
    () => publishLibrary({ db: fakeDb(), storeDir: staging, blocklist: new Set(), remoteKeys: listed, existing: prior }),
    /Nothing was written/,
  );
  assert.equal(fs.existsSync(path.join(staging, 'library.json')), false);
  fs.rmSync(staging, { recursive: true, force: true });
});

test('the CDN image read is one request and does not retry a 503', async () => {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    assert.equal(url, 'https://gallery.test/img/full/abc.jpg');
    return new Response('no', { status: 503 });
  };
  await assert.rejects(() => readCdnImage('images/full/abc.jpg', { origin: 'https://gallery.test', fetchImpl }), /HTTP 503.*Not retrying/);
  assert.equal(calls, 1);
  await assert.rejects(() => readCdnImage('images/../../library.json', { fetchImpl }), /refusing/);
  assert.equal(calls, 1);
});

test('a remote library HEAD failure keeps the text and does not HEAD again until the wait is over', async () => {
  let heads = 0;
  let gets = 0;
  const storage = {
    async getObject() {
      gets += 1;
      return { bytes: Buffer.from('{"products":[],"flavors":[],"screens":[]}'), etag: 'e1' };
    },
    async head() {
      heads += 1;
      const error = new Error('Forbidden');
      error.$metadata = { httpStatusCode: 403 };
      throw error;
    },
  };
  let time = 1_000;
  const remote = createRemoteLibrary({ storage, now: () => time, revalidateMs: 5_000 });
  await remote.load();
  time = 2_000;
  await remote.refreshIfDue();
  assert.equal(heads, 0, 'a tool call inside the interval does not HEAD');
  time = 7_000;
  assert.equal(await remote.refreshIfDue(), '{"products":[],"flavors":[],"screens":[]}');
  assert.equal(heads, 1);
  assert.equal(gets, 1, 'a failed HEAD does not download the body');
  time = 8_000;
  await remote.refreshIfDue();
  assert.equal(heads, 1, 'the cap wait suppresses the next check');
});

test('MCP image reads use the remote bytes after the local folder is renamed away', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-images-'));
  const file = `${sha('f')}.jpg`;
  fs.mkdirSync(path.join(dir, 'images/full'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'images/full', file), 'local-jpeg');
  const gone = `${dir}-renamed`;
  fs.renameSync(dir, gone);
  let fetches = 0;
  const image = await readImage({
    current: () => ({ query: { resolveImage: ({ key }) => ({ key, filePath: path.join(gone, key) }) } }),
    storeDir: gone,
    folder: 'full',
    file,
    readRemote: async (key) => {
      fetches += 1;
      assert.equal(key, `images/full/${file}`);
      assert.equal(fs.existsSync(dir), false);
      return Buffer.from('from-cdn');
    },
  });
  assert.equal(fetches, 1);
  assert.equal(image.bytes.toString(), 'from-cdn');
  fs.rmSync(gone, { recursive: true, force: true });
});

test('a partial listing refuses publish instead of writing a smaller library', async () => {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-'));
  const listed = new Map([[sampleFull, { key: sampleFull, size: 4 }], ['library.json', { key: 'library.json', size: 2 }]]);
  assert.equal(listingMissesLibrary(prior, listed, staging), true);
  await assert.rejects(
    () => publishLibrary({ db: fakeDb(), storeDir: staging, blocklist: new Set(), remoteKeys: listed, existing: prior }),
    /Nothing was written/,
  );
  assert.equal(fs.existsSync(path.join(staging, 'library.json')), false);
  fs.rmSync(staging, { recursive: true, force: true });
});

test('publish refuses when a done Version is neither staged nor on B2', async () => {
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'stage-'));
  for (const key of [sampleFull, samplePublic, iconKey]) {
    fs.mkdirSync(path.dirname(path.join(staging, key)), { recursive: true });
    fs.writeFileSync(path.join(staging, key), 'kept');
  }
  const listed = new Map([sampleFull, samplePublic, iconKey].map((key) => [key, { key, size: 4 }]));
  await assert.rejects(
    () => publishLibrary({ db: fakeDb(), storeDir: staging, blocklist: new Set(), remoteKeys: listed, existing: prior }),
    /done Version/,
  );
  assert.equal(fs.existsSync(path.join(staging, 'library.json')), false);
  fs.rmSync(staging, { recursive: true, force: true });
});

test('a same-etag HEAD does not change the library stamp', async () => {
  let time = 1_000;
  const storage = {
    async getObject() { return { bytes: Buffer.from('{"products":[],"flavors":[],"screens":[]}'), etag: 'e1' }; },
    async head() { return { etag: 'e1' }; },
  };
  const remote = createRemoteLibrary({ storage, now: () => time, revalidateMs: 5_000 });
  await remote.load();
  const stamp = remote.stamp();
  let parses = 0;
  const current = createLibrarySource({
    remote,
    libraryQuery: {
      parsePublishedLibrary(text) {
        parses += 1;
        return { dir: null, sample: false, sampleNote: null, generatedAt: null, products: [], flavors: [], screens: [], flows: [], text };
      },
      createLibraryQuery(library) { return { library }; },
    },
  });
  current();
  time = 7_000;
  await remote.refreshIfDue();
  current();
  assert.equal(remote.stamp(), stamp);
  assert.equal(parses, 1);
});

test('MCP serves an image through the pinned query module, which joins library.dir', async () => {
  const pinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'query-pin-'));
  const source = execFileSync('git', ['show', '16397a8bf233:src/library-query.mjs'], { encoding: 'utf8' });
  fs.writeFileSync(path.join(pinDir, 'library-query.mjs'), source);
  const libraryQuery = await import(pathToFileURL(path.join(pinDir, 'library-query.mjs')).href);
  assert.equal(libraryQuery.parsePublishedLibrary, undefined);

  const file = `${sha('9')}.jpg`;
  const full = `images/full/${file}`;
  const text = JSON.stringify({
    products: [{ id: 'old.test', name: 'Old', domain: 'old.test', category: null }],
    flavors: [{ id: 'fund-list', name: 'fund list', nameTh: null }],
    screens: [{
      id: 'old.test__home__desktop__t0', productId: 'old.test', flavor: 'fund-list', viewport: 'desktop',
      pageUrl: 'https://old.test/', pageTitle: null, tileIndex: 0,
      versions: [{
        id: 'v', capturedAt: '2026-11-06T00:00:00Z', blurState: 'done', thaiRatio: 0.5,
        imageKeyFull: full, imageKeyPublic: `images/public/${sha('8')}.jpg`, width: 2, height: 2,
      }],
    }],
  });
  const remote = { text: () => text, stamp: () => 'pin' };
  const current = createLibrarySource({ libraryQuery, remote });
  assert.equal(typeof current().library.dir, 'string');
  assert.equal(fs.existsSync(path.join(current().library.dir, full)), false);
  const image = await readImage({
    current, folder: 'full', file, readRemote: async (key) => {
      assert.equal(key, full);
      return Buffer.from('pinned-cdn');
    },
  });
  assert.equal(image.bytes.toString(), 'pinned-cdn');
  fs.rmSync(pinDir, { recursive: true, force: true });
  fs.rmSync(current().library.dir, { recursive: true, force: true });
});
