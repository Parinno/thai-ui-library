// node --test gallery/qa/b2-cache.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLibraryQuery, loadPublishedLibrary } from '../../src/library-query.mjs';
import { CACHE_CHUNK_CHARS, DATA_CACHE_JSON_LIMIT, ERROR_CACHE_CONTROL, IMAGE_BROWSER_CACHE_CONTROL, IMAGE_CDN_CACHE_CONTROL } from '../lib/cache-policy.ts';
import { imageUrlFor } from '../lib/list-image.ts';
import { servePublishedImage } from '../lib/image-response.ts';
import { cacheClock, createMapCache, explicitCache, origin, readImageBytes, readLibraryText, resetPublishedReadsForTests, splitCacheValue } from '../lib/published-read.ts';

const fixtureDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures/library');
const publicFile = '4522cf16c9b63b0689ccabf556579442d336684e840cbacfe31051e548fdf289.jpg';

function installCache() {
  const store = createMapCache();
  explicitCache.current = store;
  resetPublishedReadsForTests();
  return store;
}

function cacheHeader(response, name) {
  return response.headers.get(name);
}

test('a served image is cached for a year and a B2 failure is not cached at all', async () => {
  const bytes = new Uint8Array([1, 2, 3, 4]);
  let remoteCalls = 0;
  const remote = async () => {
    remoteCalls++;
    return bytes;
  };
  const resolve = (key) => ({ key, filePath: null });
  const ok = await servePublishedImage({
    variant: 'public', file: 'abc.jpg', resolve, source: 'b2', readLocal: async () => bytes, readRemote: remote,
  });
  assert.equal(ok.status, 200);
  assert.equal(cacheHeader(ok, 'Content-Type'), 'image/jpeg');
  assert.equal(cacheHeader(ok, 'Cache-Control'), IMAGE_BROWSER_CACHE_CONTROL);
  assert.equal(cacheHeader(ok, 'CDN-Cache-Control'), IMAGE_CDN_CACHE_CONTROL);
  assert.equal(cacheHeader(ok, 'Vercel-CDN-Cache-Control'), IMAGE_CDN_CACHE_CONTROL);
  assert.match(cacheHeader(ok, 'Cache-Control'), /immutable/);
  assert.equal(cacheHeader(ok, 'X-Content-Type-Options'), 'nosniff');
  assert.deepEqual(new Uint8Array(await ok.arrayBuffer()), bytes);
  assert.equal(remoteCalls, 1);

  const cap = new Error('Cannot download file, download bandwidth or transaction (Class B) cap exceeded');
  const failed = await servePublishedImage({
    variant: 'full', file: 'abc.jpg', resolve, source: 'b2', readLocal: async () => bytes,
    readRemote: async () => { throw cap; },
  });
  assert.equal(failed.status, 503);
  assert.equal(cacheHeader(failed, 'Cache-Control'), ERROR_CACHE_CONTROL);
  assert.equal(cacheHeader(failed, 'CDN-Cache-Control'), 'no-store');
  assert.equal(cacheHeader(failed, 'Vercel-CDN-Cache-Control'), 'no-store');
  assert.equal(cacheHeader(failed, 'Cache-Control').includes('immutable'), false);
  assert.equal(cacheHeader(failed, 'Cache-Control').includes('31536000'), false);

  const missing = await servePublishedImage({
    variant: 'public', file: 'nope.jpg', resolve: () => { const error = new Error('No servable image has that key'); error.code = 'unknown_image'; throw error; },
    source: 'b2', readLocal: async () => bytes, readRemote: async () => { throw new Error('should not read B2'); },
  });
  assert.equal(missing.status, 404);
  assert.equal(cacheHeader(missing, 'Cache-Control'), ERROR_CACHE_CONTROL);
  assert.equal(cacheHeader(missing, 'Vercel-CDN-Cache-Control'), 'no-store');
});

test('cache values are split under the 2 MB item limit on stable keys', () => {
  const parts = splitCacheValue('x'.repeat(CACHE_CHUNK_CHARS * 2 + 10));
  assert.equal(parts.length, 3);
  for (const part of parts) assert.ok(JSON.stringify(part).length <= DATA_CACHE_JSON_LIMIT);
});

test('image and library reads hit B2 once, and a failed read is not stored', async () => {
  const store = installCache();
  const started = 1_700_000_000_000;
  cacheClock.now = () => started;
  let images = 0;
  let gets = 0;
  let heads = 0;
  let imageMode = 'ok';
  let etag = 'lib-1';
  let libraryText = '{"screens":[]}';
  let failHead = false;
  origin.imageObject = async () => {
    images++;
    if (imageMode === 'cap') throw new Error('Cannot download file, download bandwidth or transaction (Class B) cap exceeded');
    if (imageMode === 'missing') return null;
    if (imageMode === 'big') return { bytes: new Uint8Array(2_000_000), etag: 'big' };
    return { bytes: new Uint8Array([9, 8, 7]), etag: 'img' };
  };
  origin.libraryHead = async () => {
    heads++;
    if (failHead) throw new Error('cap exceeded');
    return { etag };
  };
  origin.libraryObject = async () => {
    gets++;
    return { text: libraryText, etag };
  };

  const first = await readImageBytes('images/public/a.jpg');
  const second = await readImageBytes('images/public/a.jpg');
  assert.deepEqual(first, new Uint8Array([9, 8, 7]));
  assert.equal(second, first);
  assert.equal(images, 1, 'a second read of the same image does not download it again');
  assert.ok([...store.map.keys()].includes('image:v1:images_public_a.jpg:meta'));

  resetPublishedReadsForTests();
  explicitCache.current = store;
  const fromCache = await readImageBytes('images/public/a.jpg');
  assert.deepEqual(fromCache, new Uint8Array([9, 8, 7]));
  assert.equal(images, 1, 'the explicit cache still has the image after process memory is cleared');

  const keysBeforeCap = store.map.size;
  imageMode = 'cap';
  await assert.rejects(() => readImageBytes('images/public/capped.jpg'), /cap exceeded/);
  await assert.rejects(() => readImageBytes('images/public/capped.jpg'), /unavailable/);
  assert.equal(images, 2, 'a cap error is not downloaded again during the short backoff');
  assert.equal(store.map.size, keysBeforeCap, 'a cap error is not written to the cache');
  cacheClock.now = () => started + 61_000;
  await assert.rejects(() => readImageBytes('images/public/capped.jpg'), /cap exceeded/);
  assert.equal(images, 3, 'the cap error is tried again after the backoff');

  imageMode = 'missing';
  cacheClock.now = () => started;
  assert.equal(await readImageBytes('images/public/gone.jpg'), null);
  assert.equal(await readImageBytes('images/public/gone.jpg'), null);
  assert.equal(images, 4, 'a missing object is not fetched again inside a minute');
  resetPublishedReadsForTests();
  explicitCache.current = store;
  cacheClock.now = () => started;
  assert.equal(await readImageBytes('images/public/gone.jpg'), null);
  assert.equal(images, 4, 'a new instance also skips B2 for that minute');
  cacheClock.now = () => started + 61_000;
  assert.equal(await readImageBytes('images/public/gone.jpg'), null);
  assert.equal(images, 5, 'a missing object is tried again after a minute');

  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  imageMode = 'ok';
  cacheClock.now = () => started;
  const saved = origin.imageObject;
  origin.imageObject = async () => {
    images++;
    await gate;
    return { bytes: new Uint8Array([1]), etag: 'same' };
  };
  const parallel = Promise.all([readImageBytes('images/public/same.jpg'), readImageBytes('images/public/same.jpg')]);
  release();
  const [left, right] = await parallel;
  assert.deepEqual(left, new Uint8Array([1]));
  assert.deepEqual(right, left);
  assert.equal(images, 6, 'two callers of one uncached image share a single download');
  origin.imageObject = saved;

  imageMode = 'big';
  const big = await readImageBytes('images/full/big.jpg');
  assert.equal(big.length, 2_000_000);
  const bigKeys = [...store.map.keys()].filter((key) => key.startsWith('image:v1:images_full_big.jpg:c:'));
  assert.ok(bigKeys.length > 1, 'an image over 2 MB is stored as more than one cache value');
  for (const key of bigKeys) assert.ok(JSON.stringify(store.map.get(key)).length <= DATA_CACHE_JSON_LIMIT);
  resetPublishedReadsForTests();
  explicitCache.current = store;
  assert.equal((await readImageBytes('images/full/big.jpg')).length, 2_000_000);
  assert.equal(images, 7, 'the chunked image is not downloaded again');

  const text = await readLibraryText({ wait: true });
  assert.equal(text, '{"screens":[]}');
  assert.equal(gets, 1);
  assert.equal(heads, 0, 'the first library read is one download, not a HEAD plus a GET');
  assert.equal(await readLibraryText(), text);
  assert.equal(gets, 1, 'library.json is not re-read inside five minutes');
  assert.ok([...store.map.keys()].includes('library:v1:meta'));
  for (const [key, value] of store.map) {
    if (key.startsWith('library:v1:')) assert.ok(JSON.stringify(value).length <= DATA_CACHE_JSON_LIMIT);
  }

  resetPublishedReadsForTests();
  explicitCache.current = store;
  assert.equal(await readLibraryText({ wait: true }), text);
  assert.equal(gets, 1, 'a new instance reads library.json from the explicit cache, not B2');
  assert.equal(heads, 0);

  cacheClock.now = () => started + 300_000;
  assert.equal(await readLibraryText({ wait: true }), text);
  assert.equal(heads, 1, 'a stale library is checked with HEAD');
  assert.equal(gets, 1, 'an unchanged etag does not download the body');

  etag = 'lib-2';
  libraryText = '{"screens":["new"]}';
  cacheClock.now = () => started + 600_000;
  assert.equal(await readLibraryText({ wait: true }), '{"screens":["new"]}');
  assert.equal(gets, 2, 'a changed etag downloads the body once');

  failHead = true;
  cacheClock.now = () => started + 900_000;
  assert.equal(await readLibraryText({ wait: true }), '{"screens":["new"]}');
  assert.equal(heads, 3);
  assert.equal(gets, 2, 'a failed check keeps the previous library');
  assert.equal(await readLibraryText(), '{"screens":["new"]}');
  assert.equal(heads, 3, 'a failed check is not retried until the interval passes');

  const bigStore = installCache();
  cacheClock.now = () => started;
  const piece = '{"id":"screen","imageKeyFull":"images/full/abc.jpg"}';
  const bigText = piece.repeat(Math.ceil(4_707_595 / piece.length)).slice(0, 4_707_595);
  assert.equal(bigText.length, 4_707_595);
  let bigGets = 0;
  origin.libraryHead = async () => ({ etag: 'live' });
  origin.libraryObject = async () => {
    bigGets++;
    return { text: bigText, etag: 'live' };
  };
  assert.equal((await readLibraryText({ wait: true })).length, 4_707_595);
  resetPublishedReadsForTests();
  explicitCache.current = bigStore;
  assert.equal((await readLibraryText({ wait: true })).length, 4_707_595);
  assert.equal(bigGets, 1, 'a 4.7 MB library.json is not downloaded again after the process restarts');
  for (const [key, value] of bigStore.map) {
    if (!key.startsWith('library:v1:')) continue;
    assert.ok(JSON.stringify(value).length <= DATA_CACHE_JSON_LIMIT, key);
  }
});

test('a real library file is served with the year-long headers, and an unknown key is not cached', async () => {
  const library = loadPublishedLibrary(fixtureDir);
  const libraryQuery = createLibraryQuery(library, { imageUrlFor });
  const resolve = (key) => libraryQuery.resolveImage({ access: 'public', key });
  const response = await servePublishedImage({
    variant: 'public',
    file: publicFile,
    resolve,
    source: 'local',
    readLocal: async (filePath) => new Uint8Array(fs.readFileSync(filePath)),
    readRemote: async () => { throw new Error('B2 should not be read for a local file'); },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), IMAGE_BROWSER_CACHE_CONTROL);
  assert.equal(response.headers.get('CDN-Cache-Control'), IMAGE_CDN_CACHE_CONTROL);
  assert.equal(response.headers.get('Vercel-CDN-Cache-Control'), IMAGE_CDN_CACHE_CONTROL);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array(fs.readFileSync(path.join(fixtureDir, 'images/public', publicFile))));

  const missing = await servePublishedImage({
    variant: 'public', file: 'nope.jpg', resolve, source: 'local',
    readLocal: async () => { throw new Error('should not read'); },
    readRemote: async () => { throw new Error('should not read'); },
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('Cache-Control'), ERROR_CACHE_CONTROL);
  assert.equal(missing.headers.get('Vercel-CDN-Cache-Control'), 'no-store');
});

