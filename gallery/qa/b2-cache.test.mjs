// node --test gallery/qa/b2-cache.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLibraryQuery, loadPublishedLibrary } from '../../src/library-query.mjs';
import { DATA_CACHE_JSON_LIMIT, ERROR_CACHE_CONTROL, IMAGE_BROWSER_CACHE_CONTROL, IMAGE_CDN_CACHE_CONTROL } from '../lib/cache-policy.ts';
import { imageUrlFor } from '../lib/list-image.ts';
import { servePublishedImage } from '../lib/image-response.ts';
import { cacheClock, dataCache, origin, readImageBytes, readLibraryText, resetPublishedReadsForTests, settleLibraryForTests } from '../lib/published-read.ts';

const fixtureDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures/library');
const publicFile = '4522cf16c9b63b0689ccabf556579442d336684e840cbacfe31051e548fdf289.jpg';

// The same contract as Next's data cache: a successful value is kept, a throw is not,
// and `false` means the value does not expire. Production passes this to unstable_cache.
function installDataCache() {
  const entries = new Map();
  const original = dataCache.getOrLoad;
  dataCache.getOrLoad = async (key, revalidate, load) => {
    const entry = entries.get(key);
    const fresh = entry && (revalidate === false || cacheClock.now() - entry.at < revalidate * 1000);
    if (entry && fresh) return entry.value;
    const value = await load();
    entries.set(key, { value, at: cacheClock.now() });
    return value;
  };
  return { entries, restore: () => { dataCache.getOrLoad = original; } };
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

test('image and library reads hit B2 once, and a failed read is not stored', async () => {
  const { entries, restore } = installDataCache();
  resetPublishedReadsForTests();
  const started = 1_700_000_000_000;
  cacheClock.now = () => started;
  let images = 0;
  let libraries = 0;
  let imageMode = 'ok';
  let failLibrary = false;
  origin.imageBytes = async () => {
    images++;
    if (imageMode === 'cap') throw new Error('Cannot download file, download bandwidth or transaction (Class B) cap exceeded');
    if (imageMode === 'missing') return null;
    if (imageMode === 'big') return new Uint8Array(1_400_000);
    return new Uint8Array([9, 8, 7]);
  };
  origin.libraryText = async () => {
    libraries++;
    if (failLibrary) throw new Error('cap exceeded');
    return '{"screens":[]}';
  };

  const first = await readImageBytes('images/public/a.jpg');
  const second = await readImageBytes('images/public/a.jpg');
  assert.deepEqual(first, new Uint8Array([9, 8, 7]));
  assert.equal(second, first);
  assert.equal(images, 1, 'a second read of the same image does not download it again');

  resetPublishedReadsForTests();
  const fromDataCache = await readImageBytes('images/public/a.jpg');
  assert.deepEqual(fromDataCache, new Uint8Array([9, 8, 7]));
  assert.equal(images, 1, 'the data cache still has the image after the process memory is cleared');

  const before = entries.size;
  imageMode = 'cap';
  await assert.rejects(() => readImageBytes('images/public/capped.jpg'), /cap exceeded/);
  await assert.rejects(() => readImageBytes('images/public/capped.jpg'), /cap exceeded/);
  assert.equal(images, 3, 'a cap error is fetched again, not replayed from cache');
  assert.equal(entries.size, before, 'a cap error is not written to the data cache');

  imageMode = 'missing';
  assert.equal(await readImageBytes('images/public/gone.jpg'), null);
  assert.equal(await readImageBytes('images/public/gone.jpg'), null);
  assert.equal(images, 5, 'a missing object is not cached as a permanent miss');

  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  imageMode = 'ok';
  origin.imageBytes = async () => {
    images++;
    await gate;
    return new Uint8Array([1]);
  };
  const parallel = Promise.all([readImageBytes('images/public/same.jpg'), readImageBytes('images/public/same.jpg')]);
  release();
  const [left, right] = await parallel;
  assert.deepEqual(left, new Uint8Array([1]));
  assert.deepEqual(right, left);
  assert.equal(images, 6, 'two callers of one uncached image share a single download');

  imageMode = 'big';
  origin.imageBytes = async () => {
    images++;
    return new Uint8Array(1_400_000);
  };
  const storedBefore = entries.size;
  const big = await readImageBytes('images/full/big.jpg');
  assert.equal(big.length, 1_400_000);
  const bigAgain = await readImageBytes('images/full/big.jpg');
  assert.equal(bigAgain.length, 1_400_000);
  assert.equal(images, 7, 'an image over the data-cache limit is kept in process memory');
  assert.equal(entries.size, storedBefore, 'an oversized image is not written to the data cache');
  assert.ok(JSON.stringify(Buffer.from(big).toString('base64')).length > DATA_CACHE_JSON_LIMIT);

  const text = await readLibraryText();
  assert.equal(text, '{"screens":[]}');
  assert.equal(await readLibraryText(), text);
  assert.equal(libraries, 1, 'library.json is not re-read inside the revalidate interval');

  resetPublishedReadsForTests();
  assert.equal(await readLibraryText(), text);
  assert.equal(libraries, 1, 'a new instance reads library.json from the data cache, not B2');

  cacheClock.now = () => started + 300_000;
  assert.equal(await readLibraryText(), text, 'a failed refresh is not what happens while the loader still works');
  await settleLibraryForTests();
  assert.equal(libraries, 2, 'once the interval passes, library.json is refreshed once');

  failLibrary = true;
  cacheClock.now = () => started + 600_000;
  assert.equal(await readLibraryText(), text, 'a failed refresh keeps the previous library');
  await settleLibraryForTests();
  assert.equal(libraries, 3);
  assert.equal(await readLibraryText(), text);
  assert.equal(libraries, 3, 'a failed refresh is not retried on the next request');

  resetPublishedReadsForTests();
  restore();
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

