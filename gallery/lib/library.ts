import { notFound } from 'next/navigation';
import { createLibraryQuery, loadPublishedLibrary, parsePublishedLibrary, LibraryError, type LibraryQuery, type PublishedLibrary } from '../../src/library-query.mjs';
import { createB2Reader, type B2Reader } from './b2';
import { imageUrlFor, listImageUrlFromScreens, type StoredScreen } from './list-image';
import { readStoreSource, type StoreSource } from './store-source';

export { imageUrlFor };

// There is no membership (ADR 0008): every page asks the same way, and nothing is capped.
export const ACCESS = 'public' as const;

// A limit big enough that a list holds every match (the query service's default is 20).
export const EVERY_SCREEN = 100_000;

// The library is kept for the life of the server. From a local folder it is read once, on first use (not
// at import, so a missing store shows the error page instead of breaking the build). From B2 it is
// fetched when the server starts (instrumentation.ts) and again in the background once it is older than
// five minutes, the same as library.json's Cache-Control; requests keep the old copy until the new one lands.
export const LIBRARY_REVALIDATE_MS = 300_000;

type Loaded = { library: PublishedLibrary; query: LibraryQuery; loadedAt: number };
type Holder = { source?: StoreSource; reader?: B2Reader; loaded?: Loaded; loading?: Promise<void> };
// On globalThis, so the server-start hook and the pages share one copy.
const holder: Holder = ((globalThis as { __galleryStore?: Holder }).__galleryStore ??= {});

export function storeSource() {
  holder.source ??= readStoreSource();
  return holder.source;
}

export function b2Reader() {
  const source = storeSource();
  if (source.kind !== 'b2') throw new Error('The published store is a local folder, not Backblaze B2.');
  holder.reader ??= createB2Reader(source.config);
  return holder.reader;
}

function build(library: PublishedLibrary): Loaded {
  return { library, query: createLibraryQuery(library, { imageUrlFor }), loadedAt: Date.now() };
}

async function fetchFromB2() {
  const source = storeSource();
  if (source.kind !== 'b2') return;
  const text = await b2Reader().getText('library.json');
  holder.loaded = build(parsePublishedLibrary(text, { label: `b2:${source.config.prefix}library.json` }));
}

function refreshInBackground() {
  holder.loading ??= fetchFromB2()
    .catch((error) => console.error('Could not refresh the published library from Backblaze B2:', (error as Error).message))
    .finally(() => { holder.loading = undefined; });
}

// Called when the server starts. A misconfigured store throws here; a B2 hiccup is only logged, and the next request tries again.
export async function loadLibrary() {
  if (storeSource().kind !== 'b2') return;
  try {
    await fetchFromB2();
  } catch (error) {
    console.error('Could not load the published library from Backblaze B2:', (error as Error).message);
  }
}

function current(): Loaded {
  const source = storeSource();
  if (source.kind === 'local') {
    holder.loaded ??= build(loadPublishedLibrary(source.dir));
    return holder.loaded;
  }
  if (!holder.loaded) {
    refreshInBackground();
    throw new Error('The published library is still loading from Backblaze B2. Try again in a moment.');
  }
  if (Date.now() - holder.loaded.loadedAt > LIBRARY_REVALIDATE_MS) refreshInBackground();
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
