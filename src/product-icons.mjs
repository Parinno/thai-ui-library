// Fills the icon of every Product in the library: those listed in the published library.json and those with servable
// Versions. A Product that already has its icon file in the store is left alone unless `refresh`.
// Icons are PNGs named by the sha256 of their bytes, written to the published store through the storage interface.
// A Product with no usable icon is recorded in product_icon.failure and reported; it never stops the run.
// `library`, when passed, is the published library already loaded (local file or the one B2 copy).
// Omit it to read library.json from storeDir.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inDomainList } from './capture-ingest.mjs';
import { iconsByDomain, servableRows } from './library-publish.mjs';
import { IconFetchError } from './icon-fetcher.mjs';

export const iconKeyOf = (png) => `images/icons/${createHash('sha256').update(png).digest('hex')}.png`;

function readLibrary(storeDir) {
  const file = path.join(storeDir, 'library.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { products: [], screens: [] };
}

// The host the Product's pages were captured on (often www.<domain>, and the bare domain may not answer at all).
// Falls back to https://<domain>/ for a Product with no captured page.
function homeUrlsByDomain(library, servable) {
  const homes = new Map();
  const pages = [...library.screens.map((screen) => [screen.productId, screen.pageUrl]), ...servable.map((row) => [row.domain, row.url])];
  for (const [domain, pageUrl] of pages) if (!homes.has(domain)) homes.set(domain, `${new URL(pageUrl).origin}/`);
  return homes;
}

// fetchIcon(homeUrl) -> { png, width, height, source, sourceUrl } or throws IconFetchError
export async function fillProductIcons({ db, iconStorage, storeDir, blocklist, fetchIcon, refresh = false, library: libraryOption }) {
  const library = libraryOption ?? readLibrary(storeDir);
  const servable = await servableRows(db);
  const homes = homeUrlsByDomain(library, servable);
  const domains = [...new Set([...library.products.map((product) => product.domain ?? product.id), ...servable.map((row) => row.domain)])]
    .filter((domain) => !inDomainList(blocklist, domain.toLowerCase()))
    .sort();
  const have = await iconsByDomain(db);
  const report = { products: domains.length, added: [], kept: 0, failed: [] };

  for (const domain of domains) {
    if (!refresh && have.has(domain) && (await iconStorage.exists(have.get(domain).key))) {
      report.kept++;
      continue;
    }
    try {
      const icon = await fetchIcon(homes.get(domain) ?? `https://${domain}/`);
      const key = iconKeyOf(icon.png);
      await iconStorage.put(key, icon.png, 'image/png');
      await db.query(
        `INSERT INTO product_icon (domain, icon_key, width, height, source, source_url, failure, checked_at)
         VALUES ($1, $2, $3, $4, $5, $6, NULL, now())
         ON CONFLICT (domain) DO UPDATE SET icon_key = $2, width = $3, height = $4, source = $5, source_url = $6, failure = NULL, checked_at = now()`,
        [domain, key, icon.width, icon.height, icon.source, icon.sourceUrl],
      );
      report.added.push({ domain, source: icon.source, size: `${icon.width}x${icon.height}`, key });
    } catch (error) {
      if (!(error instanceof IconFetchError)) throw error;
      const failure = `${error.kind}: ${error.message}`;
      await db.query(
        `INSERT INTO product_icon (domain, failure, checked_at) VALUES ($1, $2, now())
         ON CONFLICT (domain) DO UPDATE SET failure = $2, checked_at = now()`,
        [domain, failure],
      );
      report.failed.push({ domain, failure });
    }
  }
  return report;
}
