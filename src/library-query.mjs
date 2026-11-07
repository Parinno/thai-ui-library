// Read-only questions about the published library. The gallery and the MCP server both ask here,
// so the rule for what may be shown to anyone lives in exactly one place: isServable.
import fs from 'node:fs';
import path from 'node:path';

export const PAGE_CHROME = 'page-chrome';
export const PUBLIC_RESULT_CAP = 12;
const ACCESS_LEVELS = ['public', 'member'];
const DEFAULT_LIMIT = 20;

// code is one of: unknown_screen, unknown_flavor, unknown_product, unknown_image, invalid_access, invalid_argument
export class LibraryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'LibraryError';
    this.code = code;
  }
}

export function loadPublishedLibrary(dir) {
  const file = path.join(dir, 'library.json');
  let library;
  try {
    library = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read the published library at ${file}: ${error.message}`);
  }
  for (const list of ['products', 'flavors', 'screens']) {
    if (!Array.isArray(library[list])) throw new Error(`${file} has no "${list}" list`);
  }
  return {
    dir,
    sample: library.sample === true,
    sampleNote: library.sampleNote ?? null,
    generatedAt: library.generatedAt ?? null,
    products: library.products,
    flavors: library.flavors,
    screens: library.screens,
  };
}

export function createLibraryQuery(library, { imageUrlFor = (key) => key, isBlocked = () => false, publicResultCap = PUBLIC_RESULT_CAP } = {}) {
  const productsById = new Map(library.products.map((product) => [product.id, product]));
  const flavorsById = new Map(library.flavors.map((flavor) => [flavor.id, flavor]));

  for (const screen of library.screens) {
    if (!productsById.has(screen.productId)) throw new Error(`Screen ${screen.id} names unknown product ${screen.productId}`);
    if (screen.flavor !== PAGE_CHROME && !flavorsById.has(screen.flavor)) throw new Error(`Screen ${screen.id} names unknown flavor ${screen.flavor}`);
  }

  // The one servable rule: blur done, not blocked, and the Screen is not page chrome.
  function isServable(screen, version) {
    return screen.flavor !== PAGE_CHROME
      && version.blurState === 'done'
      && Boolean(version.imageKeyPublic)
      && Boolean(version.imageKeyFull)
      && !isBlocked({ screen, version });
  }

  function servableVersions(screen) {
    return screen.versions
      .filter((version) => isServable(screen, version))
      .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  }

  // Every Screen that has at least one servable Version, newest first.
  function servableScreens() {
    return library.screens
      .map((screen) => ({ screen, versions: servableVersions(screen) }))
      .filter(({ versions }) => versions.length > 0)
      .sort((a, b) => b.versions[0].capturedAt.localeCompare(a.versions[0].capturedAt) || a.screen.id.localeCompare(b.screen.id));
  }

  function versionView(screen, version, id, access) {
    const key = access === 'member' ? version.imageKeyFull : version.imageKeyPublic;
    return {
      id,
      flavor: screen.flavor,
      product: screen.productId,
      viewport: screen.viewport,
      capturedAt: version.capturedAt,
      imageUrl: imageUrlFor(key),
      thaiRatio: version.thaiRatio ?? null,
    };
  }

  function screenView({ screen, versions }, access) {
    return versionView(screen, versions[0], screen.id, access);
  }

  function checkAccess(access) {
    if (!ACCESS_LEVELS.includes(access)) throw new LibraryError('invalid_access', `access must be "public" or "member", got ${JSON.stringify(access)}`);
  }

  function countBy(screens, pick) {
    const counts = new Map();
    for (const entry of screens) counts.set(pick(entry), (counts.get(pick(entry)) ?? 0) + 1);
    return counts;
  }

  function flavorView(flavor, screenCount) {
    return { id: flavor.id, name: flavor.name, nameTh: flavor.nameTh ?? null, screenCount };
  }

  function productView(product, screenCount) {
    return { id: product.id, name: product.name, domain: product.domain, category: product.category ?? null, screenCount };
  }

  function listFlavors({ access }) {
    checkAccess(access);
    const counts = countBy(servableScreens(), ({ screen }) => screen.flavor);
    return library.flavors
      .filter((flavor) => counts.has(flavor.id))
      .map((flavor) => flavorView(flavor, counts.get(flavor.id)));
  }

  function listProducts({ access, category }) {
    checkAccess(access);
    const counts = countBy(servableScreens(), ({ screen }) => screen.productId);
    return library.products
      .filter((product) => counts.has(product.id) && (category === undefined || product.category === category))
      .map((product) => productView(product, counts.get(product.id)));
  }

  function getFlavor({ access, id }) {
    const flavor = listFlavors({ access }).find((candidate) => candidate.id === id);
    if (!flavor) throw new LibraryError('unknown_flavor', `No flavor "${id}" in the library`);
    return flavor;
  }

  function getProduct({ access, id }) {
    const product = listProducts({ access }).find((candidate) => candidate.id === id);
    if (!product) throw new LibraryError('unknown_product', `No product "${id}" in the library`);
    return product;
  }

  function searchScreens({ access, text, flavor, product, category, viewport, limit = DEFAULT_LIMIT, offset = 0 }) {
    checkAccess(access);
    if (!Number.isInteger(limit) || limit < 1) throw new LibraryError('invalid_argument', `limit must be a whole number of at least 1, got ${JSON.stringify(limit)}`);
    if (!Number.isInteger(offset) || offset < 0) throw new LibraryError('invalid_argument', `offset must be a whole number of at least 0, got ${JSON.stringify(offset)}`);
    if (flavor !== undefined) getFlavor({ access, id: flavor });
    if (product !== undefined) getProduct({ access, id: product });

    const words = (text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const matches = servableScreens().filter((entry) => {
      const { screen, versions } = entry;
      if (flavor !== undefined && screen.flavor !== flavor) return false;
      if (product !== undefined && screen.productId !== product) return false;
      if (category !== undefined && productsById.get(screen.productId).category !== category) return false;
      if (viewport !== undefined && screen.viewport !== viewport) return false;
      if (words.length === 0) return true;
      const flavorRecord = flavorsById.get(screen.flavor);
      const haystack = [flavorRecord.name, flavorRecord.nameTh, versions[0].tileText, screen.pageTitle].filter(Boolean).join(' ').toLowerCase();
      return words.every((word) => haystack.includes(word));
    });

    const windowEnd = access === 'public' ? Math.min(offset + limit, publicResultCap) : offset + limit;
    return {
      total: matches.length,
      results: matches.slice(offset, windowEnd).map((entry) => screenView(entry, access)),
    };
  }

  function getScreen({ access, id }) {
    checkAccess(access);
    const entry = servableScreens().find(({ screen }) => screen.id === id);
    if (!entry) throw new LibraryError('unknown_screen', `No screen "${id}" in the library`);
    return {
      ...screenView(entry, access),
      versions: entry.versions.map((version) => versionView(entry.screen, version, version.id, access)),
    };
  }

  // The pixel size of the Screen's latest servable image, so pages can reserve its space. Not part of the seven-field result.
  function getScreenSize({ access, id }) {
    checkAccess(access);
    const entry = servableScreens().find(({ screen }) => screen.id === id);
    if (!entry) throw new LibraryError('unknown_screen', `No screen "${id}" in the library`);
    return { width: entry.versions[0].width, height: entry.versions[0].height };
  }

  // Where the Screen was cut from: the page's title and path, and which of that page's sections (tiles) it is.
  // Sections are counted over the whole captured page, including ones never served, so the numbers stay put.
  // Not part of the seven-field result.
  function getScreenSource({ access, id }) {
    checkAccess(access);
    const entry = servableScreens().find(({ screen }) => screen.id === id);
    if (!entry) throw new LibraryError('unknown_screen', `No screen "${id}" in the library`);
    const { screen } = entry;
    const samePage = library.screens.filter((other) => other.productId === screen.productId
      && other.pageUrl === screen.pageUrl && other.viewport === screen.viewport);
    return {
      pageTitle: screen.pageTitle ?? null,
      pagePath: new URL(screen.pageUrl).pathname,
      section: screen.tileIndex + 1,
      sectionCount: Math.max(...samePage.map((other) => other.tileIndex)) + 1,
    };
  }

  // Answers which file an image key points at, or refuses. The only way the gallery turns a URL into a file.
  function resolveImage({ access, key }) {
    checkAccess(access);
    for (const screen of library.screens) {
      for (const version of screen.versions) {
        const isPublicVariant = version.imageKeyPublic === key;
        const isFullVariant = version.imageKeyFull === key;
        if (!isPublicVariant && !isFullVariant) continue;
        if (!isServable(screen, version)) continue;
        if (isFullVariant && !isPublicVariant && access !== 'member') continue;
        return { key, filePath: path.join(library.dir, key) };
      }
    }
    throw new LibraryError('unknown_image', 'No servable image has that key');
  }

  return { listFlavors, listProducts, getFlavor, getProduct, searchScreens, getScreen, getScreenSize, getScreenSource, resolveImage };
}
