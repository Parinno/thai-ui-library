// Prints the websites and pages that have no line in data/names/ yet, with the name the rules give each today.
// Read them, then add a line to sites.tsv or pages.tsv.
//   node scripts/unlisted-names.mjs [library.json]
// With no file: library.json from Backblaze when B2_BUCKET, B2_ENDPOINT, B2_REGION, B2_KEY_ID and
// B2_APPLICATION_KEY are set (a read key is enough), else ~/thai-ui-library-data/published-sample/library.json.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLibraryQuery, parsePublishedLibrary } from '../src/library-query.mjs';
import { nameLists } from '../src/name-lists.mjs';
import { createRemoteLibrary } from '../src/remote-published.mjs';
import { b2ConfigFromEnv, createB2Storage } from '../src/storage.mjs';

async function libraryText(file) {
  const b2 = file ? null : b2ConfigFromEnv();
  if (!b2) return fs.readFileSync(file ?? path.join(os.homedir(), 'thai-ui-library-data/published-sample/library.json'), 'utf8');
  const remote = createRemoteLibrary({ storage: createB2Storage({ ...b2, prefix: process.env.PUBLISHED_STORE_B2_PREFIX || 'published/' }) });
  await remote.load();
  return remote.text();
}

const library = parsePublishedLibrary(await libraryText(process.argv[2]));
const query = createLibraryQuery(library);
const listed = nameLists();

const sites = query.listProducts({ access: 'public' }).filter((product) => !listed.sites.has(product.domain));
console.log(`# ${sites.length} websites not in data/names/sites.tsv: domain, name today`);
for (const product of sites) console.log([product.domain, product.name].join('\t'));

// A screen's page id is a hash of the page's address, which is what pages.tsv is keyed by.
const addresses = new Map(library.screens.map((screen) => [crypto.createHash('sha1').update(screen.pageUrl).digest('hex').slice(0, 8), screen.pageUrl]));
const pages = new Map(query.listScreens({ access: 'public' })
  .map((screen) => [addresses.get(screen.pageId), screen])
  .filter(([url]) => !listed.pages.has(url)));
console.log(`# ${pages.size} pages not in data/names/pages.tsv: address, name today, page title`);
for (const [url, screen] of pages) console.log([url, screen.pageName, (screen.pageTitle ?? '').replace(/\s+/g, ' ')].join('\t'));
