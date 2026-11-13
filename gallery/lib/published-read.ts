import { gzipSync, gunzipSync } from 'node:zlib';
import type { B2Reader } from './b2.ts';
import { createB2Reader } from './b2.ts';
import { CACHE_CHUNK_CHARS, LIBRARY_REVALIDATE_SECONDS, MISSING_IMAGE_SECONDS } from './cache-policy.ts';
import { readStoreSource } from './store-source.ts';

// Backblaze reads that must not happen per request.
//
// Next's unstable_cache is not used. Its key includes the minified callback
// source, so a new build misses and downloads again, and one entry cannot hold
// the live library.json (about 4.7 MB; the item limit is 2 MB).
//
// Keys here are fixed strings. On Vercel they are stored in the Runtime Cache,
// which keeps an explicit key across deployments. Each stored string is small
// enough to fit. library.json is gzipped first. A stale library is checked with
// HeadObject; the body is downloaded only when the etag changes.

const LIBRARY_REVALIDATE_MS = LIBRARY_REVALIDATE_SECONDS * 1000;
const MISSING_IMAGE_MS = MISSING_IMAGE_SECONDS * 1000;
const CACHE_TTL_SECONDS = 60 * 60 * 24 * 365;
const LIBRARY_PREFIX = 'library:v1';

export type ExplicitCache = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
};

export function createMapCache(): ExplicitCache & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    async get(key) { return map.get(key); },
    async set(key, value) { map.set(key, value); },
    async delete(key) { map.delete(key); },
  };
}

const defaultStore = createMapCache();

// Tests replace `current` before a read. Production on Vercel swaps in the Runtime Cache.
export const explicitCache: { current: ExplicitCache } = { current: defaultStore };

let storeReady = false;

async function ensureRuntimeStore() {
  if (storeReady) return;
  storeReady = true;
  if (explicitCache.current !== defaultStore) return;
  if (process.env.VERCEL !== '1') return;
  try {
    const { getCache } = await import('@vercel/functions');
    const cache = getCache({ namespace: 'thai-ui-published' });
    explicitCache.current = {
      async get(key) {
        const value = await cache.get(key);
        return typeof value === 'string' ? value : undefined;
      },
      async set(key, value) {
        await cache.set(key, value, { ttl: CACHE_TTL_SECONDS, name: key });
      },
      async delete(key) {
        await cache.delete(key);
      },
    };
  } catch (error) {
    console.error('Vercel Runtime Cache is unavailable; this instance keeps B2 reads in memory only:', (error as Error).message);
  }
}

export function splitCacheValue(value: string, size = CACHE_CHUNK_CHARS): string[] {
  if (value.length === 0) return [''];
  const parts: string[] = [];
  for (let i = 0; i < value.length; i += size) parts.push(value.slice(i, i + size));
  return parts;
}

type EntryMeta = { storedAt: number; chunks: number; etag?: string; missing?: boolean };

let reader: B2Reader | undefined;

function b2() {
  if (!reader) {
    const source = readStoreSource();
    if (source.kind !== 'b2') throw new Error('The published store is a local folder, not Backblaze B2.');
    reader = createB2Reader(source.config);
  }
  return reader;
}

// Replaced in tests. Looked up at call time.
export const origin = {
  libraryHead: (): Promise<{ etag: string } | null> => b2().head('library.json'),
  libraryObject: async (): Promise<{ text: string; etag: string } | null> => {
    const object = await b2().getObject('library.json');
    if (!object) return null;
    return { text: Buffer.from(object.bytes).toString('utf8'), etag: object.etag };
  },
  imageObject: (key: string): Promise<{ bytes: Uint8Array; etag: string } | null> => b2().getObject(key),
};

export const cacheClock = { now: (): number => Date.now() };

type LibraryMemory = { text: string; etag: string; storedAt: number };
let libraryMemory: LibraryMemory | undefined;
let libraryInflight: Promise<LibraryMemory> | undefined;
let librarySuppressUntil = 0;

const imageMemory = new Map<string, { bytes: Uint8Array | null; storedAt: number; missing: boolean }>();
const imageInflight = new Map<string, Promise<Uint8Array | null>>();
const imageErrorUntil = new Map<string, number>();
const IMAGE_MEMORY_MAX = 32;

function rememberImage(key: string, entry: { bytes: Uint8Array | null; storedAt: number; missing: boolean }) {
  if (imageMemory.has(key)) imageMemory.delete(key);
  imageMemory.set(key, entry);
  while (imageMemory.size > IMAGE_MEMORY_MAX) {
    const oldest = imageMemory.keys().next().value;
    if (oldest === undefined) break;
    imageMemory.delete(oldest);
  }
}

function encodeLibrary(text: string) {
  return gzipSync(Buffer.from(text)).toString('base64');
}

function decodeLibrary(payload: string) {
  return gunzipSync(Buffer.from(payload, 'base64')).toString('utf8');
}

async function readEntry(prefix: string): Promise<{ meta: EntryMeta; payload: string } | undefined> {
  const raw = await explicitCache.current.get(`${prefix}:meta`);
  if (!raw) return undefined;
  let meta: EntryMeta;
  try {
    meta = JSON.parse(raw) as EntryMeta;
  } catch {
    return undefined;
  }
  if (meta.missing) return { meta, payload: '' };
  const parts: string[] = [];
  for (let i = 0; i < meta.chunks; i++) {
    const part = await explicitCache.current.get(`${prefix}:c:${i}`);
    if (part === undefined) return undefined;
    parts.push(part);
  }
  return { meta, payload: parts.join('') };
}

async function writeEntry(prefix: string, payload: string, meta: Omit<EntryMeta, 'chunks'>) {
  const parts = splitCacheValue(payload);
  const previous = await explicitCache.current.get(`${prefix}:meta`);
  let previousChunks = 0;
  if (previous) {
    try { previousChunks = (JSON.parse(previous) as EntryMeta).chunks ?? 0; } catch { previousChunks = 0; }
  }
  for (let i = 0; i < parts.length; i++) await explicitCache.current.set(`${prefix}:c:${i}`, parts[i]);
  await explicitCache.current.set(`${prefix}:meta`, JSON.stringify({ ...meta, chunks: parts.length }));
  for (let i = parts.length; i < previousChunks; i++) await explicitCache.current.delete(`${prefix}:c:${i}`);
}

async function writeMeta(prefix: string, meta: EntryMeta) {
  await explicitCache.current.set(`${prefix}:meta`, JSON.stringify(meta));
}

function libraryFromEntry(entry: { meta: EntryMeta; payload: string }): LibraryMemory | undefined {
  if (entry.meta.missing) return undefined;
  try {
    return { text: decodeLibrary(entry.payload), etag: entry.meta.etag ?? '', storedAt: entry.meta.storedAt };
  } catch {
    return undefined;
  }
}

async function refreshLibrary(): Promise<LibraryMemory> {
  const now = cacheClock.now();
  if (now < librarySuppressUntil) {
    if (libraryMemory) return libraryMemory;
    throw new Error('The published library is unavailable after a Backblaze error. Try again shortly.');
  }
  let current = libraryMemory;
  if (!current) {
    const entry = await readEntry(LIBRARY_PREFIX);
    const restored = entry && libraryFromEntry(entry);
    if (restored) {
      current = restored;
      libraryMemory = restored;
    }
  }
  if (current && now - current.storedAt < LIBRARY_REVALIDATE_MS) return current;
  try {
    if (current) {
      const head = await origin.libraryHead();
      if (head && head.etag === current.etag) {
        const fresh = { ...current, storedAt: now };
        libraryMemory = fresh;
        const entry = await readEntry(LIBRARY_PREFIX);
        if (entry) await writeMeta(LIBRARY_PREFIX, { ...entry.meta, storedAt: now, etag: current.etag });
        return fresh;
      }
    }
    const object = await origin.libraryObject();
    if (!object) throw new Error('library.json is not in the bucket');
    const fresh = { text: object.text, etag: object.etag, storedAt: now };
    libraryMemory = fresh;
    await writeEntry(LIBRARY_PREFIX, encodeLibrary(object.text), { storedAt: now, etag: object.etag });
    return fresh;
  } catch (error) {
    librarySuppressUntil = cacheClock.now() + LIBRARY_REVALIDATE_MS;
    if (libraryMemory) return libraryMemory;
    throw error;
  }
}

// The text of library.json. `wait` waits out a refresh that is already due.
// Without it, a stale copy is returned while one refresh runs.
export async function readLibraryText(options?: { wait?: boolean }): Promise<string> {
  await ensureRuntimeStore();
  const now = cacheClock.now();
  if (libraryMemory && now - libraryMemory.storedAt < LIBRARY_REVALIDATE_MS) return libraryMemory.text;
  if (now < librarySuppressUntil) {
    if (libraryMemory) return libraryMemory.text;
    throw new Error('The published library is unavailable after a Backblaze error. Try again shortly.');
  }
  if (!libraryInflight) libraryInflight = refreshLibrary().finally(() => { libraryInflight = undefined; });
  if (libraryMemory && !options?.wait) return libraryMemory.text;
  return (await libraryInflight).text;
}

// True when a B2 check is due. False while a recent failure is backing off,
// so a cap error is not retried on every request.
export function libraryFetchDue() {
  const now = cacheClock.now();
  if (now < librarySuppressUntil) return false;
  if (!libraryMemory) return true;
  return now - libraryMemory.storedAt >= LIBRARY_REVALIDATE_MS;
}

export function libraryStoredAt() {
  return libraryMemory?.storedAt;
}

function imagePrefix(key: string) {
  return `image:v1:${key.replaceAll('/', '_')}`;
}

async function loadImage(key: string): Promise<Uint8Array | null> {
  const now = cacheClock.now();
  const prefix = imagePrefix(key);
  const entry = await readEntry(prefix);
  if (entry?.meta.missing) {
    if (now - entry.meta.storedAt < MISSING_IMAGE_MS) {
      rememberImage(key, { bytes: null, storedAt: entry.meta.storedAt, missing: true });
      return null;
    }
  } else if (entry) {
    const bytes = new Uint8Array(Buffer.from(entry.payload, 'base64'));
    rememberImage(key, { bytes, storedAt: entry.meta.storedAt, missing: false });
    return bytes;
  }
  try {
    const object = await origin.imageObject(key);
    if (!object) {
      rememberImage(key, { bytes: null, storedAt: now, missing: true });
      await writeEntry(prefix, '', { storedAt: now, missing: true, etag: '' });
      return null;
    }
    const payload = Buffer.from(object.bytes).toString('base64');
    await writeEntry(prefix, payload, { storedAt: now, etag: object.etag });
    const bytes = new Uint8Array(object.bytes);
    rememberImage(key, { bytes, storedAt: now, missing: false });
    return bytes;
  } catch (error) {
    imageErrorUntil.set(key, cacheClock.now() + MISSING_IMAGE_MS);
    throw error;
  }
}

// The bytes of one content-hashed object, or null when the bucket has no such key.
// A miss is remembered for a minute. A thrown error (the cap) is not stored, but
// this process will not retry that key for a minute.
export function readImageBytes(key: string): Promise<Uint8Array | null> {
  const now = cacheClock.now();
  const remembered = imageMemory.get(key);
  if (remembered && (!remembered.missing || now - remembered.storedAt < MISSING_IMAGE_MS)) {
    return Promise.resolve(remembered.bytes);
  }
  const quietUntil = imageErrorUntil.get(key);
  if (quietUntil !== undefined && now < quietUntil) {
    return Promise.reject(new Error('The image store is unavailable. Try again shortly.'));
  }
  const pending = imageInflight.get(key);
  if (pending) return pending;
  const promise = ensureRuntimeStore().then(() => loadImage(key)).finally(() => { imageInflight.delete(key); });
  imageInflight.set(key, promise);
  return promise;
}

export function settleLibraryForTests() {
  return libraryInflight ?? Promise.resolve();
}

export function resetPublishedReadsForTests() {
  libraryMemory = undefined;
  libraryInflight = undefined;
  librarySuppressUntil = 0;
  imageMemory.clear();
  imageInflight.clear();
  imageErrorUntil.clear();
  reader = undefined;
  storeReady = false;
}
