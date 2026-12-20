import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { B2Reader } from './b2.ts';
import { createB2Reader } from './b2.ts';
import { readBuiltLibrary, type BuiltLibrary } from './built-library.ts';
import { CACHE_CHUNK_CHARS, LIBRARY_REVALIDATE_SECONDS, MISSING_IMAGE_SECONDS } from './cache-policy.ts';
import { readStoreSource } from './store-source.ts';

// Backblaze reads that must not happen on every request.
//
// library.json (about 11 MB) is gzipped and stored in the Vercel Runtime Cache
// under explicit keys. A matching HEAD does not read or rewrite that entry: the
// body stays paired with the etag it was written with, and a later read checks
// the sha256 in the meta. Image bytes are not put in the Runtime Cache. Hobby
// includes 200K write units and 1M read units a month (8 KB each) and pauses the
// cache for the rest of the period, up to 30 days, once that is used. The image
// cache is the CDN, from the immutable response headers.
//
// Mutable state sits on globalThis. Next bundles this module more than once;
// each copy would otherwise HEAD on its own.

const LIBRARY_REVALIDATE_MS = LIBRARY_REVALIDATE_SECONDS * 1000;
const MISSING_IMAGE_MS = MISSING_IMAGE_SECONDS * 1000;
const CACHE_TTL_SECONDS = 60 * 60 * 24 * 365;
const META_KEY = 'library:v1:meta';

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

type LibraryMemory = { text: string; etag: string; sha: string; storedAt: number };
type ImageMemory = { bytes: Uint8Array | null; storedAt: number; missing: boolean };
type Meta = { etag: string; sha256: string; chunks: number; storedAt: number };

type Shared = {
  defaultCache: ExplicitCache;
  cache: ExplicitCache;
  storePromise?: Promise<void>;
  library?: LibraryMemory;
  libraryInflight?: Promise<LibraryMemory>;
  librarySuppressUntil: number;
  images: Map<string, ImageMemory>;
  imageInflight: Map<string, Promise<Uint8Array | null>>;
  imageCapUntil: number;
  reader?: B2Reader;
};

function shared(): Shared {
  const g = globalThis as { __publishedReads?: Shared };
  if (!g.__publishedReads) {
    const cache = createMapCache();
    g.__publishedReads = {
      defaultCache: cache,
      cache,
      librarySuppressUntil: 0,
      images: new Map(),
      imageInflight: new Map(),
      imageCapUntil: 0,
    };
  }
  return g.__publishedReads;
}

// Tests replace `current` before a read. Production on Vercel swaps in the Runtime Cache.
export const explicitCache = {
  get current() { return shared().cache; },
  set current(cache: ExplicitCache) { shared().cache = cache; },
};

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

async function ensureRuntimeStore() {
  const state = shared();
  state.storePromise ??= installRuntimeStore(state);
  await state.storePromise;
}

async function installRuntimeStore(state: Shared) {
  if (state.cache !== state.defaultCache) return;
  if (process.env.VERCEL !== '1') return;
  try {
    const { getCache } = await import('@vercel/functions');
    if (state.cache !== state.defaultCache) return;
    const cache = getCache({
      namespace: 'thai-ui-published',
      // The default hash is 32 bits. A few library keys do not need that, but a
      // collision would serve the wrong file.
      keyHashFunction: (key) => createHash('sha256').update(key).digest('hex'),
    });
    state.cache = {
      async get(key) {
        const value = await cache.get(key);
        return typeof value === 'string' ? value : undefined;
      },
      async set(key, value) {
        await cache.set(key, value, { ttl: CACHE_TTL_SECONDS, name: 'library.json' });
      },
      async delete(key) {
        await cache.delete(key);
      },
    };
  } catch (error) {
    console.error('Vercel Runtime Cache is unavailable; this process keeps library.json in memory only:', (error as Error).message);
  }
}

export function splitCacheValue(value: string, size = CACHE_CHUNK_CHARS): string[] {
  if (value.length === 0) return [''];
  const parts: string[] = [];
  for (let i = 0; i < value.length; i += size) parts.push(value.slice(i, i + size));
  return parts;
}

function chunkKey(etag: string, payloadSha: string, index: number) {
  return `library:v1:${sha256(etag)}:${payloadSha}:c:${index}`;
}

let localReader: B2Reader | undefined;

function b2() {
  const state = shared();
  if (!state.reader) {
    if (!localReader) {
      const source = readStoreSource();
      if (source.kind !== 'b2') throw new Error('The published store is a local folder, not Backblaze B2.');
      localReader = createB2Reader(source.config);
    }
    state.reader = localReader;
  }
  return state.reader;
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

function encodeLibrary(text: string) {
  return gzipSync(Buffer.from(text)).toString('base64');
}

function decodeLibrary(payload: string) {
  return gunzipSync(Buffer.from(payload, 'base64')).toString('utf8');
}

async function readMeta(): Promise<Meta | undefined> {
  const raw = await shared().cache.get(META_KEY);
  if (!raw) return undefined;
  try {
    const meta = JSON.parse(raw) as Meta;
    if (!meta.etag || !meta.sha256 || !meta.chunks) return undefined;
    return meta;
  } catch {
    return undefined;
  }
}

// Chunks are named by the etag and the payload hash. A meta that lost the race
// with a slow cache write does not point at an older body.
async function readVerified(meta: Meta): Promise<LibraryMemory | undefined> {
  const parts: string[] = [];
  for (let i = 0; i < meta.chunks; i++) {
    const part = await shared().cache.get(chunkKey(meta.etag, meta.sha256, i));
    if (part === undefined) return undefined;
    parts.push(part);
  }
  const payload = parts.join('');
  if (sha256(payload) !== meta.sha256) return undefined;
  try {
    return { text: decodeLibrary(payload), etag: meta.etag, sha: meta.sha256, storedAt: meta.storedAt };
  } catch {
    return undefined;
  }
}

// What a process that has no library yet can open pages from without a download: the copy this deployment was built
// with, which lasts as long as the deployment, and the one in the shared cache, newer at times, which Vercel may drop.
type SavedCopies = { built?: BuiltLibrary; meta?: Meta };

async function findSavedCopies(): Promise<SavedCopies> {
  return { built: await readBuiltLibrary(), meta: await readMeta().catch(() => undefined) };
}

// The copy of that version, or the newest one when no version is asked for.
async function openSavedCopy({ built, meta }: SavedCopies, etag?: string): Promise<LibraryMemory | undefined> {
  const fromBuild = built && (!etag || built.etag === etag) ? { ...built, sha: '' } : undefined;
  if (fromBuild && (etag || !meta || meta.storedAt <= fromBuild.storedAt)) return fromBuild;
  const fromCache = meta && (!etag || meta.etag === etag) ? await readVerified(meta).catch(() => undefined) : undefined;
  return fromCache ?? fromBuild;
}

async function writeLibrary(text: string, etag: string, storedAt: number) {
  const payload = encodeLibrary(text);
  const payloadSha = sha256(payload);
  const parts = splitCacheValue(payload);
  const cache = shared().cache;
  for (let i = 0; i < parts.length; i++) await cache.set(chunkKey(etag, payloadSha, i), parts[i]);
  await cache.set(META_KEY, JSON.stringify({ etag, sha256: payloadSha, chunks: parts.length, storedAt }));
  return payloadSha;
}

async function refreshLibrary(): Promise<LibraryMemory> {
  const state = shared();
  const now = cacheClock.now();
  if (now < state.librarySuppressUntil) {
    if (state.library) return state.library;
    throw new Error('The published library is unavailable after a Backblaze error. Try again shortly.');
  }
  if (state.library && now - state.library.storedAt < LIBRARY_REVALIDATE_MS) return state.library;
  const saved = state.library ? {} : await findSavedCopies();

  try {
    if (state.library) {
      const head = await origin.libraryHead();
      // An empty etag is not a match: two missing tags must not count as equal.
      if (head?.etag && head.etag === state.library.etag) {
        state.library = { ...state.library, storedAt: now };
        return state.library;
      }
    } else if (saved.built || saved.meta) {
      const recent = now - Math.max(saved.built?.storedAt ?? 0, saved.meta?.storedAt ?? 0) < LIBRARY_REVALIDATE_MS;
      const etag = recent ? undefined : (await origin.libraryHead())?.etag;
      const copy = recent || etag ? await openSavedCopy(saved, etag) : undefined;
      if (copy) {
        state.library = recent ? copy : { ...copy, storedAt: now };
        return state.library;
      }
    }
    const object = await origin.libraryObject();
    if (!object) throw new Error('library.json is not in the bucket');
    const payloadSha = object.etag ? await writeLibrary(object.text, object.etag, now) : '';
    const fresh = { text: object.text, etag: object.etag, sha: payloadSha, storedAt: now };
    state.library = fresh;
    return fresh;
  } catch (error) {
    // A new process has no memory. A saved copy can still be good: a warm
    // instance does not bump its storedAt, so this one HEADs, and a cap error
    // on that HEAD must not hide the verified bytes.
    if (!state.library) {
      state.library = await openSavedCopy(saved);
      const opened = state.library ? `the copy saved ${new Date(state.library.storedAt).toISOString()}` : 'no copy, so pages cannot open';
      console.warn(`Backblaze did not give library.json (${(error as Error).message}). This process has ${opened}.`);
    }
    state.librarySuppressUntil = cacheClock.now() + LIBRARY_REVALIDATE_MS;
    if (state.library) return state.library;
    throw error;
  }
}

// The text of library.json. `wait` waits out a refresh that is already due.
// Without it, a stale copy is returned while one refresh runs.
export async function readLibraryText(options?: { wait?: boolean }): Promise<string> {
  await ensureRuntimeStore();
  const state = shared();
  const now = cacheClock.now();
  if (state.library && now - state.library.storedAt < LIBRARY_REVALIDATE_MS) return state.library.text;
  if (now < state.librarySuppressUntil) {
    if (state.library) return state.library.text;
    throw new Error('The published library is unavailable after a Backblaze error. Try again shortly.');
  }
  if (!state.libraryInflight) state.libraryInflight = refreshLibrary().finally(() => { shared().libraryInflight = undefined; });
  if (state.library && !options?.wait) return state.library.text;
  return (await state.libraryInflight).text;
}

export function libraryFetchDue() {
  const state = shared();
  const now = cacheClock.now();
  if (now < state.librarySuppressUntil) return false;
  if (!state.library) return true;
  return now - state.library.storedAt >= LIBRARY_REVALIDATE_MS;
}

export function libraryStoredAt() {
  return shared().library?.storedAt;
}

function rememberImage(key: string, entry: ImageMemory) {
  const images = shared().images;
  if (images.has(key)) images.delete(key);
  images.set(key, entry);
  while (images.size > 32) {
    const oldest = images.keys().next().value;
    if (oldest === undefined) break;
    images.delete(oldest);
  }
}

function statusCode(error: unknown) {
  if (!error || typeof error !== 'object') return undefined;
  const named = error as { $metadata?: { httpStatusCode?: number }; statusCode?: number; $response?: { statusCode?: number } };
  const status = named.$metadata?.httpStatusCode ?? named.statusCode ?? named.$response?.statusCode;
  return typeof status === 'number' ? status : undefined;
}

function isCapError(error: unknown) {
  // B2 answers the daily cap with 403. The message is the fallback when the
  // status was wrapped away.
  if (statusCode(error) === 403) return true;
  const message = error instanceof Error ? error.message : '';
  return /cap exceeded|download bandwidth|transaction \(Class B\)/i.test(message);
}

async function loadImage(key: string): Promise<Uint8Array | null> {
  const state = shared();
  const now = cacheClock.now();
  if (now < state.imageCapUntil) throw new Error('The image store is unavailable. Try again shortly.');
  const remembered = state.images.get(key);
  if (remembered && (!remembered.missing || now - remembered.storedAt < MISSING_IMAGE_MS)) return remembered.bytes;
  try {
    const object = await origin.imageObject(key);
    if (!object) {
      rememberImage(key, { bytes: null, storedAt: now, missing: true });
      return null;
    }
    const bytes = new Uint8Array(object.bytes);
    rememberImage(key, { bytes, storedAt: now, missing: false });
    return bytes;
  } catch (error) {
    if (isCapError(error)) state.imageCapUntil = cacheClock.now() + MISSING_IMAGE_MS;
    throw error;
  }
}

// Bytes of one content-hashed object, or null when the bucket has no such key.
// Kept in this process only. A miss is remembered for a minute. One cap error
// pauses every image fetch in the process for a minute.
export function readImageBytes(key: string): Promise<Uint8Array | null> {
  const state = shared();
  const now = cacheClock.now();
  if (now < state.imageCapUntil) return Promise.reject(new Error('The image store is unavailable. Try again shortly.'));
  const remembered = state.images.get(key);
  if (remembered && (!remembered.missing || now - remembered.storedAt < MISSING_IMAGE_MS)) {
    return Promise.resolve(remembered.bytes);
  }
  const pending = state.imageInflight.get(key);
  if (pending) return pending;
  const promise = loadImage(key).finally(() => { shared().imageInflight.delete(key); });
  state.imageInflight.set(key, promise);
  return promise;
}

export function resetPublishedReadsForTests() {
  const state = shared();
  state.library = undefined;
  state.libraryInflight = undefined;
  state.librarySuppressUntil = 0;
  state.images.clear();
  state.imageInflight.clear();
  state.imageCapUntil = 0;
  state.reader = undefined;
  state.storePromise = undefined;
  localReader = undefined;
}
