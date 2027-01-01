// Read-only questions about the published library. The gallery and the MCP server both ask here,
// so the rule for what may be shown to anyone lives in exactly one place: isServable.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { nameLists } from './name-lists.mjs';
import { namePages } from './page-names.mjs';
import { siteNameByRule } from './site-name.mjs';
import { bangkokDay } from './bangkok-day.mjs';

export const PAGE_CHROME = 'page-chrome';
// The Flavor the classifier gives a capture that is a site's block or challenge page, not its design.
export const BLOCK_PAGE = 'error-page';
// Flavors whose Screens are never served, and that the library need not list.
const NEVER_SERVED_FLAVORS = [PAGE_CHROME, BLOCK_PAGE];
export const KINDS = ['website', 'web-app', 'mobile-app'];
const ACCESS_LEVELS = ['public', 'member'];
const DEFAULT_LIMIT = 20;

// code is one of: unknown_screen, unknown_section, unknown_flavor, unknown_product, unknown_flow, unknown_image, invalid_access, invalid_argument
export class LibraryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'LibraryError';
    this.code = code;
  }
}

export function loadPublishedLibrary(dir) {
  const file = path.join(dir, 'library.json');
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    throw new Error(`Cannot read the published library at ${file}: ${error.message}`);
  }
  return parsePublishedLibrary(text, { dir, label: file });
}

// What a site's home page calls itself, in the order its own words are most to least a product name.
const declaredNames = (names) => [names?.ogSiteName, names?.applicationName, names?.jsonLdName, ...(names?.jsonLdAlternateName ?? [])].filter(Boolean);

// The library from the text of its library.json, read from anywhere (a folder, or Backblaze B2).
// With no `dir` there is no local folder: resolveImage then returns the key only, and the caller fetches it.
export function parsePublishedLibrary(text, { dir = null, label = 'library.json' } = {}) {
  let library;
  try {
    library = JSON.parse(text);
  } catch (error) {
    throw new Error(`Cannot read the published library at ${label}: ${error.message}`);
  }
  const file = label;
  for (const list of ['products', 'flavors', 'screens']) {
    if (!Array.isArray(library[list])) throw new Error(`${file} has no "${list}" list`);
  }
  if (library.flows !== undefined && !Array.isArray(library.flows)) throw new Error(`${file} has a "flows" that is not a list`);
  return {
    dir,
    sample: library.sample === true,
    sampleNote: library.sampleNote ?? null,
    generatedAt: library.generatedAt ?? null,
    products: library.products,
    flavors: library.flavors,
    screens: library.screens,
    flows: library.flows ?? [],
  };
}

// The capture month of a timestamp in Bangkok time (UTC+7, no daylight saving), e.g. "2026-11".
export function monthOf(capturedAt) {
  return bangkokDay(new Date(capturedAt)).slice(0, 7);
}

// A Section with no kind is a Website Section.
function kindOf(screen) {
  return screen.kind ?? 'website';
}

// The page a Section was cut from, the same at every size: a short hash of its address, so it fits in a URL.
const pageIds = new Map();
function pageIdOf(section) {
  let id = pageIds.get(section.pageUrl);
  if (id === undefined) {
    id = crypto.createHash('sha1').update(section.pageUrl).digest('hex').slice(0, 8);
    pageIds.set(section.pageUrl, id);
  }
  return id;
}

export function createLibraryQuery(library, { imageUrlFor = (key) => key, isBlocked = () => false, names = nameLists() } = {}) {
  const productsById = new Map(library.products.map((product) => [product.id, product]));
  const flavorsById = new Map(library.flavors.map((flavor) => [flavor.id, flavor]));

  for (const screen of library.screens) {
    if (!productsById.has(screen.productId)) throw new Error(`Screen ${screen.id} names unknown product ${screen.productId}`);
    if (!NEVER_SERVED_FLAVORS.includes(screen.flavor) && !flavorsById.has(screen.flavor)) throw new Error(`Screen ${screen.id} names unknown flavor ${screen.flavor}`);
    if (!KINDS.includes(kindOf(screen))) throw new Error(`Screen ${screen.id} has unknown kind ${screen.kind}`);
  }

  const screensById = new Map(library.screens.map((screen) => [screen.id, screen]));
  for (const flow of library.flows) {
    if (!productsById.has(flow.productId)) throw new Error(`Flow ${flow.id} names unknown product ${flow.productId}`);
    if (!KINDS.includes(flow.kind)) throw new Error(`Flow ${flow.id} has unknown kind ${flow.kind}`);
    for (const screenId of flow.screenIds) {
      if (!screensById.has(screenId)) throw new Error(`Flow ${flow.id} names unknown screen ${screenId}`);
    }
  }

  // A Screen is a slice of a captured page, so when one slice is classified as a block page the page was
  // a block page, and so are its other slices (the classifier calls a lower slice blank).
  const pageKey = (screen) => `${screen.productId}|${screen.pageUrl}|${screen.viewport}`;
  const blockPages = new Set(library.screens.filter((screen) => screen.flavor === BLOCK_PAGE).map(pageKey));

  // Counted over every slice of the page, including ones never served.
  const sectionCounts = new Map();
  for (const screen of library.screens) {
    const key = pageKey(screen);
    sectionCounts.set(key, Math.max(sectionCounts.get(key) ?? 0, screen.tileIndex + 1));
  }

  // A capture whose page answered with an error status (a block or challenge page, 4xx or 5xx).
  function isErrorCapture(screen, version) {
    return blockPages.has(pageKey(screen)) || version.httpStatus >= 400;
  }

  // The one servable rule: blur done, not blocked, not page chrome, and not a block or error page.
  function isServable(screen, version) {
    return screen.flavor !== PAGE_CHROME
      && !isErrorCapture(screen, version)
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

  // A query answers over one library that does not change, so what it works out once it keeps.
  // Pages ask many questions per request; without this each one re-sorted every Screen.
  const servableByMonth = new Map();
  const servableByIdByMonth = new Map();
  const productsByFilter = new Map();

  // Every Screen that has at least one servable Version, newest first.
  // With a month ("2026-11"), each Screen is taken as it looked at the end of that month: Versions
  // captured later are left out, and a Screen first captured later is left out.
  function servableScreens({ month } = {}) {
    let screens = servableByMonth.get(month);
    if (!screens) {
      screens = Object.freeze(computeServableScreens(month));
      servableByMonth.set(month, screens);
    }
    return screens;
  }

  // The same Screens by id. A page asks about thousands of Screens one at a time, so each must be a lookup, not a scan.
  function servableById({ month } = {}) {
    let byId = servableByIdByMonth.get(month);
    if (!byId) {
      byId = new Map(servableScreens({ month }).map((entry) => [entry.screen.id, entry]));
      servableByIdByMonth.set(month, byId);
    }
    return byId;
  }

  function servableSection(id) {
    const entry = servableById().get(id);
    if (!entry) throw new LibraryError('unknown_section', `No section "${id}" in the library`);
    return entry;
  }

  function computeServableScreens(month) {
    return library.screens
      .map((screen) => ({
        screen,
        versions: servableVersions(screen).filter((version) => month === undefined || monthOf(version.capturedAt) <= month),
      }))
      .filter(({ versions }) => versions.length > 0)
      .sort((a, b) => b.versions[0].capturedAt.localeCompare(a.versions[0].capturedAt) || a.screen.id.localeCompare(b.screen.id));
  }

  function versionView(screen, version, id, access) {
    // Everyone is served the full-resolution image; there is no membership (ADR 0005).
    const key = version.imageKeyFull;
    return {
      id,
      flavor: flavorOf(screen),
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

  function flavorView(flavor, sectionCount) {
    return { id: flavor.id, name: flavor.name, nameTh: flavor.nameTh ?? null, sectionCount };
  }

  // Product and page names are worked out here, at read time, over everything the library holds: a name does
  // not change with the month, size or Product Kind asked about, and library.json is left as published.
  let pagesByProductId;
  function pagesOf(productId) {
    if (!pagesByProductId) {
      pagesByProductId = new Map();
      for (const { screen, versions } of servableScreens()) {
        if (!pagesByProductId.has(screen.productId)) pagesByProductId.set(screen.productId, new Map());
        const pages = pagesByProductId.get(screen.productId);
        const known = pages.get(screen.pageUrl);
        if (!known || versions[0].capturedAt > known.capturedAt) {
          pages.set(screen.pageUrl, { url: screen.pageUrl, title: screen.pageTitle, menu: screen.pageMenu, emptyPage: screen.emptyPage, capturedAt: versions[0].capturedAt });
        }
      }
    }
    return [...(pagesByProductId.get(productId)?.values() ?? [])];
  }

  const siteNames = new Map();
  function siteNameOf(product) {
    let name = siteNames.get(product.id);
    if (name === undefined) {
      const home = () => pagesOf(product.id).filter((page) => new URL(page.url).pathname === '/').map((page) => page.title);
      name = names.sites.get(product.domain) ?? siteNameByRule(product.domain, [product.name, ...home(), ...declaredNames(product.siteNames)]);
      siteNames.set(product.id, name);
    }
    return name;
  }

  const pageNamesByProduct = new Map();
  function pageNameOf(screen) {
    let pageNames = pageNamesByProduct.get(screen.productId);
    if (!pageNames) {
      const product = productsById.get(screen.productId);
      pageNames = namePages({ domain: product.domain, name: siteNameOf(product) }, pagesOf(product.id), names.pages);
      pageNamesByProduct.set(screen.productId, pageNames);
    }
    return pageNames.get(screen.pageUrl);
  }

  // Eligibility is fixed across viewport, month and other query filters.
  let jobFlavors;
  function flavorsForJobs() {
    if (jobFlavors) return jobFlavors;
    const counts = new Map();
    for (const { screen } of servableScreens()) {
      if (screen.flavor !== 'untagged' || kindOf(screen) !== 'website') continue;
      const page = pageNameOf(screen);
      if (!page.job) continue;
      const count = counts.get(page.job) ?? { sections: 0, products: new Set(), nameTh: page.jobTh };
      count.sections += 1;
      count.products.add(screen.productId);
      counts.set(page.job, count);
    }
    jobFlavors = new Map();
    const existingIds = { Home: 'home-page', 'About us': 'about-page', Article: 'article-page' };
    for (const [name, count] of counts) {
      if (count.sections < 10 || count.products.size < 3) continue;
      const id = existingIds[name] ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (!existingIds[name] && flavorsById.has(id)) throw new Error(`Page job ${name} conflicts with flavor ${id}`);
      const flavor = { id, name, nameTh: count.nameTh };
      jobFlavors.set(name, flavor);
      flavorsById.set(id, flavor);
    }
    return jobFlavors;
  }

  function flavorOf(screen) {
    if (screen.flavor !== 'untagged' || kindOf(screen) !== 'website') return screen.flavor;
    return flavorsForJobs().get(pageNameOf(screen).job)?.id ?? screen.flavor;
  }

  // The Product's logo, when the store has one: where to fetch it and its size. Null when it has none.
  function productView(product, sectionCount, pageCount, kinds) {
    return {
      id: product.id, name: siteNameOf(product), domain: product.domain, category: product.category ?? null, kinds, sectionCount, pageCount,
      iconUrl: product.iconKey ? imageUrlFor(product.iconKey) : null,
      iconWidth: product.iconKey ? product.iconWidth ?? null : null,
      iconHeight: product.iconKey ? product.iconHeight ?? null : null,
    };
  }

  function checkKind(kind) {
    if (kind !== undefined && !KINDS.includes(kind)) throw new LibraryError('invalid_argument', `kind must be one of ${KINDS.join(', ')}, got ${JSON.stringify(kind)}`);
  }

  function listFlavors({ access }) {
    checkAccess(access);
    flavorsForJobs();
    const counts = countBy(servableScreens(), ({ screen }) => flavorOf(screen));
    return [...flavorsById.values()]
      .filter((flavor) => counts.has(flavor.id))
      .map((flavor) => flavorView(flavor, counts.get(flavor.id)));
  }

  // With a kind, only the Products that have Sections of that kind, counted on those Sections.
  function listProducts({ access, kind, category }) {
    checkAccess(access);
    checkKind(kind);
    const key = `${kind}|${category}`;
    if (!productsByFilter.has(key)) productsByFilter.set(key, computeProducts(kind, category));
    return productsByFilter.get(key).map((product) => ({ ...product, kinds: [...product.kinds] }));
  }

  function computeProducts(kind, category) {
    const kindsByProduct = new Map();
    const counts = new Map();
    const pagesByProduct = new Map();
    for (const { screen } of servableScreens()) {
      const id = screen.productId;
      if (!kindsByProduct.has(id)) kindsByProduct.set(id, new Set());
      kindsByProduct.get(id).add(kindOf(screen));
      if (kind !== undefined && kindOf(screen) !== kind) continue;
      counts.set(id, (counts.get(id) ?? 0) + 1);
      if (!pagesByProduct.has(id)) pagesByProduct.set(id, new Set());
      pagesByProduct.get(id).add(pageIdOf(screen));
    }
    return library.products
      .filter((product) => counts.has(product.id) && (category === undefined || product.category === category))
      .map((product) => {
        const kinds = KINDS.filter((candidate) => kindsByProduct.get(product.id).has(candidate));
        return productView(product, counts.get(product.id), pagesByProduct.get(product.id).size, kinds);
      });
  }

  function getFlavor({ access, id }) {
    const flavor = listFlavors({ access }).find((candidate) => candidate.id === id);
    if (!flavor) throw new LibraryError('unknown_flavor', `No flavor "${id}" in the library`);
    return flavor;
  }

  function getProduct({ access, id, kind }) {
    const product = listProducts({ access, kind }).find((candidate) => candidate.id === id);
    if (!product) throw new LibraryError('unknown_product', `No product "${id}" in the library`);
    return product;
  }

  // The capture months a Product has servable Versions or Flows in (optionally for one kind), newest first.
  function listProductMonths({ access, id, kind }) {
    getProduct({ access, id, kind });
    const months = new Set();
    for (const screen of library.screens) {
      if (screen.productId !== id || (kind !== undefined && kindOf(screen) !== kind)) continue;
      for (const version of servableVersions(screen)) months.add(monthOf(version.capturedAt));
    }
    for (const flow of listFlows({ access, kind, product: id })) months.add(flow.month);
    return [...months].sort().reverse();
  }

  function searchSections({ access, text, flavor, product, category, kind, month, viewport, limit = DEFAULT_LIMIT, offset = 0 }) {
    checkAccess(access);
    checkKind(kind);
    if (!Number.isInteger(limit) || limit < 1) throw new LibraryError('invalid_argument', `limit must be a whole number of at least 1, got ${JSON.stringify(limit)}`);
    if (!Number.isInteger(offset) || offset < 0) throw new LibraryError('invalid_argument', `offset must be a whole number of at least 0, got ${JSON.stringify(offset)}`);
    if (flavor !== undefined) getFlavor({ access, id: flavor });
    if (product !== undefined) getProduct({ access, id: product });

    const words = (text ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const matches = servableScreens({ month }).filter((entry) => {
      const { screen, versions } = entry;
      if (kind !== undefined && kindOf(screen) !== kind) return false;
      if (flavor !== undefined && flavorOf(screen) !== flavor) return false;
      if (product !== undefined && screen.productId !== product) return false;
      if (category !== undefined && productsById.get(screen.productId).category !== category) return false;
      if (viewport !== undefined && screen.viewport !== viewport) return false;
      if (words.length === 0) return true;
      const flavorRecord = flavorsById.get(flavorOf(screen));
      const site = productsById.get(screen.productId);
      const page = pageNameOf(screen);
      const haystack = [flavorRecord.name, flavorRecord.nameTh, versions[0].tileText, screen.pageTitle,
        page.pageName, page.jobTh, siteNameOf(site), site.name, site.domain].filter(Boolean).join(' ').toLowerCase();
      return words.every((word) => haystack.includes(word));
    });

    return {
      total: matches.length,
      results: matches.slice(offset, offset + limit).map((entry) => screenView(entry, access)),
    };
  }

  function getSection({ access, id }) {
    checkAccess(access);
    const entry = servableSection(id);
    return {
      ...screenView(entry, access),
      versions: entry.versions.map((version) => versionView(entry.screen, version, version.id, access)),
    };
  }

  // The pixel size of the Screen's latest servable image, so pages can reserve its space. Not part of the seven-field result.
  function getSectionSize({ access, id }) {
    checkAccess(access);
    const entry = servableSection(id);
    return { width: entry.versions[0].width, height: entry.versions[0].height };
  }

  // Where the Screen was cut from: the page's title and path, and which of that page's sections (tiles) it is.
  // Sections are counted over the whole captured page, including ones never served, so the numbers stay put.
  // Not part of the seven-field result.
  function getSectionSource({ access, id }) {
    checkAccess(access);
    const { screen } = servableSection(id);
    return {
      kind: kindOf(screen),
      pageId: pageIdOf(screen),
      pageName: pageNameOf(screen).pageName,
      pageTitle: screen.pageTitle ?? null,
      pagePath: new URL(screen.pageUrl).pathname,
      section: screen.tileIndex + 1,
      sectionCount: sectionCounts.get(pageKey(screen)),
    };
  }

  // A Screen is one whole captured page at one size: its Sections stacked in the order they were cut.
  // Two records for the same Section (a page captured twice and tagged twice) count once, the newest.
  function screenViews({ access, kind, product, month, viewport }) {
    const bySection = new Map();
    for (const entry of servableScreens({ month })) {
      const { screen } = entry;
      if ((kind !== undefined && kindOf(screen) !== kind) || (product !== undefined && screen.productId !== product)
        || (viewport !== undefined && screen.viewport !== viewport)) continue;
      const key = `${screen.productId}|${pageIdOf(screen)}|${screen.viewport}`;
      const sections = bySection.get(key) ?? new Map();
      const kept = sections.get(screen.tileIndex);
      if (!kept || entry.versions[0].capturedAt > kept.versions[0].capturedAt) sections.set(screen.tileIndex, entry);
      bySection.set(key, sections);
    }
    return [...bySection.values()].map((sections) => {
      const ordered = [...sections.values()].sort((a, b) => a.screen.tileIndex - b.screen.tileIndex);
      const { screen } = ordered[0];
      return {
        id: `${screen.productId}__p${pageIdOf(screen)}__${screen.viewport}`,
        pageId: pageIdOf(screen),
        product: screen.productId,
        kind: kindOf(screen),
        viewport: screen.viewport,
        pageName: pageNameOf(screen).pageName,
        pageTitle: screen.pageTitle ?? null,
        pagePath: new URL(screen.pageUrl).pathname,
        capturedAt: ordered.map((entry) => entry.versions[0].capturedAt).sort().at(-1),
        sectionCount: ordered.length,
        sections: ordered.map((entry) => screenView(entry, access)),
      };
    }).sort((a, b) => a.pagePath.length - b.pagePath.length || a.pagePath.localeCompare(b.pagePath));
  }

  // The Screens of a Product, a kind, a capture month or a size, in page order. The same pages at every size.
  function listScreens({ access, kind, product, month, viewport }) {
    checkAccess(access);
    checkKind(kind);
    if (product !== undefined) getProduct({ access, id: product });
    return screenViews({ access, kind, product, month, viewport });
  }

  function getScreen({ access, id }) {
    checkAccess(access);
    const found = screenViews({ access }).find((screen) => screen.id === id);
    if (!found) throw new LibraryError('unknown_screen', `No screen "${id}" in the library`);
    return found;
  }

  function flowView(flow, screenCount) {
    return { id: flow.id, productId: flow.productId, kind: flow.kind, name: flow.name, capturedAt: flow.capturedAt, month: monthOf(flow.capturedAt), screenCount };
  }

  // A Flow's Screens in its own order, each as it looked in the Flow's capture month. Screens that
  // cannot be served are left out; a Flow with none left does not exist.
  function flowScreens(flow) {
    const byId = servableById({ month: monthOf(flow.capturedAt) });
    return flow.screenIds.filter((id) => byId.has(id)).map((id) => byId.get(id));
  }

  function servableFlows() {
    return library.flows
      .map((flow) => ({ flow, entries: flowScreens(flow) }))
      .filter(({ entries }) => entries.length > 0);
  }

  function listFlows({ access, kind, product, month, name }) {
    checkAccess(access);
    checkKind(kind);
    if (product !== undefined) getProduct({ access, id: product });
    return servableFlows()
      .filter(({ flow }) => (kind === undefined || flow.kind === kind)
        && (product === undefined || flow.productId === product)
        && (month === undefined || monthOf(flow.capturedAt) === month)
        && (name === undefined || flow.name === name))
      .map(({ flow, entries }) => flowView(flow, entries.length));
  }

  // The names Flows go by within a kind, with how many Flows, Products and Screens each covers.
  function listFlowNames({ access, kind }) {
    const flows = listFlows({ access, kind });
    const names = [...new Set(flows.map((flow) => flow.name))].sort();
    return names.map((name) => {
      const named = flows.filter((flow) => flow.name === name);
      return {
        name,
        flowCount: named.length,
        productCount: new Set(named.map((flow) => flow.productId)).size,
        screenCount: named.reduce((sum, flow) => sum + flow.screenCount, 0),
      };
    });
  }

  function getFlow({ access, id }) {
    checkAccess(access);
    const found = servableFlows().find(({ flow }) => flow.id === id);
    if (!found) throw new LibraryError('unknown_flow', `No flow "${id}" in the library`);
    return { ...flowView(found.flow, found.entries.length), screens: found.entries.map((entry) => screenView(entry, access)) };
  }

  // Answers which file an image key points at, or refuses. The only way the gallery turns a URL into a file.
  // A key is a Screen image of a servable Version, or the logo of a Product that has a servable Screen.
  function resolveImage({ access, key }) {
    checkAccess(access);
    for (const product of listProducts({ access })) {
      if (productsById.get(product.id).iconKey === key) return { key, filePath: library.dir ? path.join(library.dir, key) : null };
    }
    for (const screen of library.screens) {
      for (const version of screen.versions) {
        const isPublicVariant = version.imageKeyPublic === key;
        const isFullVariant = version.imageKeyFull === key;
        if (!isPublicVariant && !isFullVariant) continue;
        if (!isServable(screen, version)) continue;
        return { key, filePath: library.dir ? path.join(library.dir, key) : null };
      }
    }
    throw new LibraryError('unknown_image', 'No servable image has that key');
  }

  return { listFlavors, listProducts, listProductMonths, listScreens, getScreen, getFlavor, getProduct, listFlows, listFlowNames, getFlow, searchSections, getSection, getSectionSize, getSectionSource, resolveImage };
}
