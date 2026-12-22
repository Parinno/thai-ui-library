// The websites and pages of a library that have no line in data/names/ yet, with the name the rules give each today.
// Read by a person (docs/agents/weekly-names.md), and written beside each published library by the Capture workflow.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createLibraryQuery } from './library-query.mjs';
import { nameLists } from './name-lists.mjs';

const addressKey = (url) => crypto.createHash('sha1').update(url).digest('hex').slice(0, 8);

// `library` is a parsed library.json; a file without a "flows" list (the publish step's copy) reads as none.
export function unlistedNames(library) {
  const query = createLibraryQuery({ ...library, flows: library.flows ?? [] });
  const listed = nameLists();
  const sites = query.listProducts({ access: 'public' })
    .filter((product) => !listed.sites.has(product.domain))
    .map((product) => ({ domain: product.domain, name: product.name }));
  // A screen's page id is a hash of the page's address, which is what pages.tsv is keyed by.
  const addresses = new Map(library.screens.map((screen) => [addressKey(screen.pageUrl), screen.pageUrl]));
  const pages = new Map(query.listScreens({ access: 'public' })
    .map((screen) => [addresses.get(screen.pageId), screen])
    .filter(([url]) => !listed.pages.has(url)));
  return {
    sites,
    pages: [...pages].map(([url, screen]) => ({ url, name: screen.pageName, title: (screen.pageTitle ?? '').replace(/\s+/g, ' ') })),
  };
}

// The text the script prints and the workflow saves: a header with the library's checksum, then one line per name.
export function unlistedReport(library, { libraryMd5, generatedAt }) {
  const { sites, pages } = unlistedNames(library);
  const lines = [
    `# library ${libraryMd5 ?? 'unknown'}, generated ${generatedAt ?? 'unknown'}`,
    `# ${sites.length} websites not in data/names/sites.tsv: domain, name today`,
    ...sites.map((site) => [site.domain, site.name].join('\t')),
    `# ${pages.length} pages not in data/names/pages.tsv: address, name today, page title`,
    ...pages.map((page) => [page.url, page.name, page.title].join('\t')),
  ];
  return `${lines.join('\n')}\n`;
}

// Writes the report for the workflow's artifact. It never throws: a publish that has already happened must not fail
// because its name list could not be written, so the failure is returned for the run's summary instead.
export function writeUnlistedReport(file, library, options) {
  try {
    fs.writeFileSync(file, unlistedReport(library, options));
    return { written: true };
  } catch (error) {
    return { written: false, error: error.message };
  }
}
