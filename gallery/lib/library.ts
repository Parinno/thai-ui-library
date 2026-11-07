import os from 'node:os';
import path from 'node:path';
import { notFound } from 'next/navigation';
import { createLibraryQuery, loadPublishedLibrary, LibraryError, type LibraryQuery } from '../../src/library-query.mjs';

const storeDir = process.env.PUBLISHED_STORE ?? path.join(os.homedir(), 'thai-ui-library-data', 'published-sample');

// There is no membership (ADR 0008): every page asks the same way, and nothing is capped.
export const ACCESS = 'public' as const;

// A limit big enough that a list holds every match (the query service's default is 20).
export const EVERY_SCREEN = 100_000;

// Image keys look like images/full/<sha256>.jpg; the gallery serves them from /img/full/<sha256>.jpg.
export function imageUrlFor(key: string) {
  return `/${key.replace(/^images\//, 'img/')}`;
}

// Read on first use, not at import, so a missing store shows the error page instead of breaking the build.
let loaded: ReturnType<typeof open> | undefined;

function open() {
  const library = loadPublishedLibrary(storeDir);
  return { library, query: createLibraryQuery(library, { imageUrlFor }) };
}

function current() {
  loaded ??= open();
  return loaded;
}

export function libraryInfo() {
  const { sample, sampleNote, generatedAt } = current().library;
  return { sample, sampleNote, generatedAt };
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

// An id in the address that the library does not have is a missing page, not a crash.
export function orNotFound<T>(ask: () => T): T {
  try {
    return ask();
  } catch (error) {
    if (error instanceof LibraryError && error.code.startsWith('unknown_')) notFound();
    throw error;
  }
}
