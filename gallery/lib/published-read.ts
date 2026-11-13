import { unstable_cache } from 'next/cache.js';
import { createB2Reader, type B2Reader } from './b2.ts';
import { exceedsDataCache, LIBRARY_REVALIDATE_SECONDS } from './cache-policy.ts';
import { readStoreSource } from './store-source.ts';

// Reads of the published store that must not hit Backblaze on every request.
// `unstable_cache` is the Next data cache: one copy per environment, shared by
// every instance, and still there after a deploy. `use cache` is not used here
// because its key includes the deployment id, so a redeploy would miss and
// download from B2 again.
// The callback throws on failure and on a value that will not fit. unstable_cache
// does not store a throw, so a cap error is never replayed as a hit.

const LIBRARY_REVALIDATE_MS = LIBRARY_REVALIDATE_SECONDS * 1000;

let reader: B2Reader | undefined;

function b2() {
  if (!reader) {
    const source = readStoreSource();
    if (source.kind !== 'b2') throw new Error('The published store is a local folder, not Backblaze B2.');
    reader = createB2Reader(source.config);
  }
  return reader;
}

// Replaced in tests. Looked up at call time so a test can swap the body.
export const origin = {
  libraryText: (): Promise<string> => b2().getText('library.json'),
  imageBytes: (key: string): Promise<Uint8Array | null> => b2().getBytes(key),
};

export const cacheClock = { now: (): number => Date.now() };

type TooBig = Error & { text?: string; bytes?: Uint8Array };

function tooBig(name: string): TooBig {
  const error = new Error(name) as TooBig;
  error.name = name;
  return error;
}

async function loadLibraryText(): Promise<string> {
  const text = await origin.libraryText();
  if (exceedsDataCache(text)) {
    const error = tooBig('TooBigForDataCache');
    error.text = text;
    throw error;
  }
  return text;
}

async function loadImageBase64(key: string): Promise<string> {
  const bytes = await origin.imageBytes(key);
  if (!bytes) {
    const error = new Error(`No such object: ${key}`);
    error.name = 'MissingObject';
    throw error;
  }
  const encoded = Buffer.from(bytes).toString('base64');
  if (exceedsDataCache(encoded)) {
    const error = tooBig('TooBigForDataCache');
    error.bytes = bytes;
    throw error;
  }
  return encoded;
}

// One stable callback per key. unstable_cache keys on the callback's source plus these
// key parts, so a new wrapper each call still hits the same entry.
async function readThroughDataCache<T>(key: string, revalidate: number | false, load: () => Promise<T>): Promise<T> {
  return unstable_cache(load, [key], { revalidate })();
}

// Tests replace getOrLoad. Production is Next's data cache (unstable_cache).
export const dataCache = {
  getOrLoad: readThroughDataCache,
};

let libraryMemory: { text: string; at: number } | undefined;
let libraryInflight: Promise<string> | undefined;

const imageMemory = new Map<string, Uint8Array>();
const imageInflight = new Map<string, Promise<Uint8Array | null>>();
const IMAGE_MEMORY_MAX = 32;

function rememberImage(key: string, bytes: Uint8Array) {
  if (imageMemory.has(key)) imageMemory.delete(key);
  imageMemory.set(key, bytes);
  while (imageMemory.size > IMAGE_MEMORY_MAX) {
    const oldest = imageMemory.keys().next().value;
    if (oldest === undefined) break;
    imageMemory.delete(oldest);
  }
}

async function fetchLibraryText(): Promise<string> {
  try {
    return await dataCache.getOrLoad('published-library-json-v1', LIBRARY_REVALIDATE_SECONDS, loadLibraryText);
  } catch (error) {
    if (error instanceof Error && error.name === 'TooBigForDataCache' && typeof (error as TooBig).text === 'string') {
      return (error as TooBig).text!;
    }
    throw error;
  }
}

// The text of library.json. Within five minutes this does not call B2 or the
// data cache. After that, one refresh runs; a failure keeps the previous text
// and does not retry until the interval has passed again.
export async function readLibraryText(): Promise<string> {
  const now = cacheClock.now();
  if (libraryMemory && now - libraryMemory.at < LIBRARY_REVALIDATE_MS) return libraryMemory.text;
  if (!libraryInflight) {
    libraryInflight = fetchLibraryText()
      .then((text) => {
        libraryMemory = { text, at: cacheClock.now() };
        return text;
      })
      .catch((error: unknown) => {
        if (libraryMemory) {
          libraryMemory = { text: libraryMemory.text, at: cacheClock.now() };
          return libraryMemory.text;
        }
        throw error;
      })
      .finally(() => { libraryInflight = undefined; });
  }
  if (libraryMemory) return libraryMemory.text;
  return libraryInflight;
}

// Used when the server starts before Next's data cache exists: the direct read
// still fills the five-minute memory so the next requests do not all go to B2.
export function rememberLibraryText(text: string) {
  libraryMemory = { text, at: cacheClock.now() };
}

async function loadImage(key: string): Promise<Uint8Array | null> {
  try {
    const encoded = await dataCache.getOrLoad(`published-image-v1:${key}`, false, () => loadImageBase64(key));
    const bytes = new Uint8Array(Buffer.from(encoded, 'base64'));
    rememberImage(key, bytes);
    return bytes;
  } catch (error) {
    if (error instanceof Error && error.name === 'MissingObject') return null;
    if (error instanceof Error && error.name === 'TooBigForDataCache' && (error as TooBig).bytes) {
      const bytes = (error as TooBig).bytes!;
      rememberImage(key, bytes);
      return bytes;
    }
    throw error;
  }
}

// The bytes of one content-hashed object, or null when the bucket has no such key.
// Concurrent calls for the same key share one B2 read. A throw is not remembered.
export function readImageBytes(key: string): Promise<Uint8Array | null> {
  const remembered = imageMemory.get(key);
  if (remembered) return Promise.resolve(remembered);
  const pending = imageInflight.get(key);
  if (pending) return pending;
  const promise = loadImage(key).finally(() => { imageInflight.delete(key); });
  imageInflight.set(key, promise);
  return promise;
}

// The in-process library refresh returns the previous text immediately. Tests await this
// to see whether that refresh downloaded anything.
export function settleLibraryForTests() {
  return libraryInflight ?? Promise.resolve();
}

export function resetPublishedReadsForTests() {
  libraryMemory = undefined;
  libraryInflight = undefined;
  imageMemory.clear();
  imageInflight.clear();
  reader = undefined;
}
