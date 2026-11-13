import { notFound } from 'next/navigation';
import { createLibraryQuery, loadPublishedLibrary, parsePublishedLibrary, LibraryError, type LibraryQuery, type PublishedLibrary } from '../../src/library-query.mjs';
import { LIBRARY_REVALIDATE_SECONDS } from './cache-policy.ts';
import { imageUrlFor, listImageUrlFromScreens, type StoredScreen } from './list-image.ts';
import { libraryFetchDue, libraryStoredAt, readLibraryText } from './published-read.ts';
import { readStoreSource, type StoreSource } from './store-source.ts';

export { imageUrlFor };

// There is no membership (ADR 0008): every page asks the same way, and nothing is capped.
export const ACCESS = 'public' as const;

// A limit big enough that a list holds every match (the query service's default is 20).
export const EVERY_SCREEN = 100_000;

// From a local folder the library is read once, on first use (not at import, so a missing store
// shows the error page instead of breaking the build). From B2 the text comes from
// published-read.ts: one storedAt, a HEAD every five minutes, and a download only when
// the etag changes. This process keeps the parsed copy for that same storedAt.
export const LIBRARY_REVALIDATE_MS = LIBRARY_REVALIDATE_SECONDS * 1000;

type Loaded = { library: PublishedLibrary; query: LibraryQuery; loadedAt: number };
type Holder = { source?: StoreSource; loaded?: Loaded; loading?: Promise<void> };
// On globalThis, so the server-start hook and the pages share one copy.
const holder: Holder = ((globalThis as { __galleryStore?: Holder }).__galleryStore ??= {});

export function storeSource() {
  holder.source ??= readStoreSource();
  return holder.source;
}

function build(library: PublishedLibrary, loadedAt = Date.now()): Loaded {
  return { library, query: createLibraryQuery(library, { imageUrlFor }), loadedAt };
}

function libraryLabel() {
  const source = storeSource();
  return source.kind === 'b2' ? `b2:${source.config.prefix}library.json` : 'library.json';
}

async function refreshLibrary() {
  const text = await readLibraryText({ wait: true });
  holder.loaded = build(parsePublishedLibrary(text, { label: libraryLabel() }), libraryStoredAt() ?? Date.now());
}

function refreshInBackground() {
  holder.loading ??= refreshLibrary()
    .catch((error: unknown) => {
      console.error('Could not refresh the published library from Backblaze B2:', (error as Error).message);
    })
    .finally(() => { holder.loading = undefined; });
  return holder.loading;
}

// Called when the server starts. Uses the same cache as a request: a warm Runtime
// Cache entry is not a B2 download. A misconfigured store throws; a B2 hiccup is only logged.
export async function loadLibrary() {
  if (storeSource().kind !== 'b2') return;
  try {
    await refreshLibrary();
  } catch (error) {
    console.error('Could not load the published library from Backblaze B2:', (error as Error).message);
  }
}

// The image route awaits this so the first request waits for the library instead of failing.
export async function ensureLibrary() {
  if (storeSource().kind !== 'b2') return;
  if (holder.loaded && !libraryFetchDue()) return;
  if (!libraryFetchDue()) throw new Error('The published library is unavailable after a Backblaze error. Try again shortly.');
  await refreshInBackground();
  if (!holder.loaded) throw new Error('The published library is still loading from Backblaze B2.');
}

function current(): Loaded {
  const source = storeSource();
  if (source.kind === 'local') {
    holder.loaded ??= build(loadPublishedLibrary(source.dir));
    return holder.loaded;
  }
  if (!holder.loaded) {
    if (libraryFetchDue()) refreshInBackground();
    throw new Error('The published library is still loading from Backblaze B2. Try again in a moment.');
  }
  if (libraryFetchDue()) refreshInBackground();
  return holder.loaded;
}

// Lists, grids and thumbnails ask for this. The Screen viewer keeps section.imageUrl (the full file).
export function listImageUrlFor(section: { id: string; imageUrl: string }) {
  return listImageUrlFromScreens(section, current().library.screens as StoredScreen[]);
}

export const query: LibraryQuery = {
  listFlavors: (options) => current().query.listFlavors(options),
  listProducts: (options) => current().query.listProducts(options),
  listProductMonths: (options) => current().query.listProductMonths(options),
  listScreens: (options) => current().query.listScreens(options),
  getScreen: (options) => current().query.getScreen(options),
  getFlavor: (options) => current().query.getFlavor(options),
  getProduct: (options) => current().query.getProduct(options),
  listFlows: (options) => current().query.listFlows(options),
  listFlowNames: (options) => current().query.listFlowNames(options),
  getFlow: (options) => current().query.getFlow(options),
  searchSections: (options) => current().query.searchSections(options),
  getSection: (options) => current().query.getSection(options),
  getSectionSize: (options) => current().query.getSectionSize(options),
  getSectionSource: (options) => current().query.getSectionSource(options),
  resolveImage: (options) => current().query.resolveImage(options),
};

// Checked by name, not instanceof: hosted, the query is built in the instrumentation bundle, whose copy of
// LibraryError is a different class from the one the pages import.
function isUnknownIdError(error: unknown) {
  return error instanceof Error && error.name === 'LibraryError' && String((error as LibraryError).code).startsWith('unknown_');
}

// An id in the address that the library does not have is a missing page, not a crash.
export function orNotFound<T>(ask: () => T): T {
  try {
    return ask();
  } catch (error) {
    if (isUnknownIdError(error)) notFound();
    throw error;
  }
}
