// Writes the published store's library.json (gallery-mvp docs/agents/gallery-contract.md) from Postgres.
// Only Versions whose blur is done and whose blurred files are already in the store are listed.
// Entries this service did not write (the existing sample) are kept as they are; only blocklisted domains are removed.
// A Version whose blurred image is byte-identical to one those entries already show (an unchanged tile of a page the
// sample has) is not listed again; image keys are sha256 of the bytes, so equal keys mean equal images.
// A Section recorded as blank (section_check) is not listed, whoever wrote its entry.
// For a site in data/site-editions.tsv, pages not captured from its address there are not listed either. Its Product stays,
// so its name and category are the same when the new pages arrive.
// library.json is replaced atomically, so the gallery sees the old file or the new one, never half.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inDomainList } from './capture-ingest.mjs';
import { listingMissesLibrary } from './published-catalog.mjs';

export const PUBLISHED_BY = 'data-service';
// No tagger runs in the $0 plan, so new Screens get one page type until Flavor tagging exists.
export const UNTAGGED_FLAVOR = { id: 'untagged', name: 'untagged', nameTh: null };
// The most of the live library one publish takes away, wrong editions and blank Sections together. A replacement that
// loses more than 2% of the Screens or Versions is taken for a mistake, so the rest wait for later publishes.
export const MAX_HIDDEN_SHARE = 0.015;

const shortHash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 8);

export function screenIdOf({ domain, pageKind, url, viewport, tileIndex }) {
  return `${domain}__${pageKind}-${shortHash(url)}__${viewport}__t${tileIndex}`;
}

export async function servableRows(db) {
  const { rows } = await db.query(
    `SELECT p.domain, p.name AS product_name, p.category, pg.url, s.viewport, s.tile_index,
            v.id AS version_id, v.captured_at, v.thai_ratio, v.tile_text, v.capture,
            v.image_key_blurred, v.image_key_public, v.faces_blurred, v.width, v.height
       FROM screen_version v
       JOIN screen s ON s.id = v.screen_id
       JOIN page pg ON pg.id = s.page_id
       JOIN product p ON p.id = pg.product_id
      WHERE v.capture_id IS NOT NULL AND v.blur_state = 'done'
        AND v.image_key_blurred IS NOT NULL AND v.image_key_public IS NOT NULL
      ORDER BY p.domain, pg.url, s.viewport, s.tile_index, v.captured_at`,
  );
  return rows;
}

export async function iconsByDomain(db) {
  const { rows } = await db.query('SELECT domain, icon_key, width, height FROM product_icon WHERE icon_key IS NOT NULL');
  return new Map(rows.map((row) => [row.domain, { key: row.icon_key, width: row.width, height: row.height }]));
}

// Pure: (library already in the store or null, servable rows, blocklist) -> new library.
// icons: Map of domain -> { key, width, height }. Every Product gets iconKey, null when it has no icon file in the store.
export function buildLibrary(existing, rows, { blocklist = new Set(), storeHas = () => true, now = new Date(), icons = new Map(), blankKeys = new Set(), editions = new Map() } = {}) {
  const base = existing ?? { sample: false, sampleNote: null, products: [], flavors: [], screens: [] };
  const allowed = (domain) => !inDomainList(blocklist, String(domain).toLowerCase());

  const products = base.products.filter((product) => allowed(product.domain ?? product.id));
  const screens = base.screens.filter((screen) => screen.publishedBy !== PUBLISHED_BY && allowed(screen.productId));
  const flavors = base.flavors.filter((flavor) => flavor.id !== UNTAGGED_FLAVOR.id);

  const listed = new Set(base.screens.flatMap((screen) => screen.versions.map((version) => version.id)));
  let budget = Math.floor(listed.size * MAX_HIDDEN_SHARE);
  let blankLeftOut = 0;
  let blankStillListed = 0;
  // whether a Version can be left out now; one the live library lists counts against the budget
  const canDrop = (version) => {
    if (!listed.has(version.id)) return true;
    if (budget === 0) return false;
    budget--;
    return true;
  };
  const withoutBlank = (screen) => {
    const versions = screen.versions.filter((version) => {
      if (!blankKeys.has(version.imageKeyPublic)) return true;
      if (!canDrop(version)) { blankStillListed++; return true; }
      blankLeftOut++;
      return false;
    });
    return versions.length ? [{ ...screen, versions }] : [];
  };
  const inEdition = new Set(); // ids of the Versions captured from their site's address
  const replaced = new Set(); // domains that have one
  let wrongEditionLeftOut = 0;
  let wrongEditionStillListed = 0;
  // Sites hidden at once go first, so they get the budget before the ones that already have their new pages to show.
  const withoutWrongEditions = (all) => {
    const dropped = new Set();
    for (const keepOld of [false, true]) {
      for (const screen of all) {
        const edition = editions.get(screen.productId);
        if (!edition || edition.keepOld !== keepOld || (keepOld && !replaced.has(screen.productId))) continue;
        for (const version of screen.versions) {
          if (inEdition.has(version.id)) continue;
          if (!canDrop(version)) { wrongEditionStillListed++; continue; }
          dropped.add(version);
          wrongEditionLeftOut++;
        }
      }
    }
    return all.flatMap((screen) => {
      const versions = screen.versions.filter((version) => !dropped.has(version));
      return versions.length ? [{ ...screen, versions }] : [];
    });
  };

  const productIds = new Set(products.map((product) => product.id));
  const existingImages = new Set(screens.flatMap((screen) => screen.versions.flatMap((version) => [version.imageKeyFull, version.imageKeyPublic])));
  let sameImageAsExisting = 0;
  const ours = new Map();
  // What each site's home page calls it, from a capture that kept it. A product with none has siteNames null.
  const siteNames = new Map();
  for (const row of rows) {
    if (!allowed(row.domain)) continue;
    if (!storeHas(row.image_key_blurred) || !storeHas(row.image_key_public)) continue;
    if (existingImages.has(row.image_key_blurred) || existingImages.has(row.image_key_public)) {
      sameImageAsExisting++;
      continue;
    }
    const capture = row.capture;
    const id = screenIdOf({ domain: row.domain, pageKind: capture.pageKind, url: row.url, viewport: row.viewport, tileIndex: row.tile_index });
    if (!ours.has(id)) {
      ours.set(id, {
        id,
        productId: row.domain,
        flavor: UNTAGGED_FLAVOR.id,
        viewport: row.viewport,
        pageUrl: row.url,
        pageTitle: capture.title ?? null,
        pageMenu: capture.menu ?? null,
        tileIndex: row.tile_index,
        publishedBy: PUBLISHED_BY,
        versions: [],
      });
    }
    const shown = ours.get(id);
    shown.pageMenu ??= capture.menu ?? null;
    if (capture.siteNames) siteNames.set(row.domain, capture.siteNames);
    const capturedAt = new Date(row.captured_at).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const versionId = `${id}@${capturedAt.slice(0, 10)}-v${row.version_id}`;
    const address = editions.get(row.domain)?.address;
    if (address && capture.edition === address) {
      inEdition.add(versionId);
      replaced.add(row.domain);
    }
    ours.get(id).versions.push({
      id: versionId,
      capturedAt,
      thaiRatio: row.thai_ratio ?? null,
      tileText: row.tile_text || null,
      facesBlurred: row.faces_blurred,
      imageKeyFull: row.image_key_blurred,
      imageKeyPublic: row.image_key_public,
      width: row.width,
      height: row.height,
      blurState: 'done',
      captureId: capture.folder ? `${capture.folder}/${capture.file}#t${row.tile_index}` : null,
    });
    if (!productIds.has(row.domain)) {
      productIds.add(row.domain);
      products.push({ id: row.domain, name: row.product_name, domain: row.domain, category: row.category ?? null, siteNames: null });
    }
  }

  const withIcon = ({ iconKey: _key, iconWidth: _width, iconHeight: _height, ...product }) => {
    const icon = icons.get(product.domain ?? product.id);
    const names = siteNames.get(product.domain ?? product.id);
    if (names) product = { ...product, siteNames: names };
    if (!icon || !storeHas(icon.key)) return { ...product, iconKey: null };
    return { ...product, iconKey: icon.key, ...(icon.width && icon.height ? { iconWidth: icon.width, iconHeight: icon.height } : {}) };
  };

  const shown = withoutWrongEditions([...screens, ...ours.values()]).flatMap(withoutBlank);
  if (shown.some((screen) => screen.publishedBy === PUBLISHED_BY)) flavors.push(UNTAGGED_FLAVOR);

  return {
    sameImageAsExisting,
    blankLeftOut,
    blankStillListed,
    wrongEditionLeftOut,
    wrongEditionStillListed,
    sample: base.sample === true,
    sampleNote: base.sampleNote ?? null,
    generatedAt: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    products: products.map(withIcon),
    flavors,
    screens: shown,
  };
}

function writeAtomically(file, text) {
  const temp = `${file}.${process.pid}.part`;
  const fd = fs.openSync(temp, 'w');
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(temp, file);
}

// `remoteKeys` is the one B2 listing (a Map of key -> object), or null when B2 is not configured.
// `existing`, when the property is passed, is the previous library (local file, or the one GET from B2).
// Omit it to read library.json from storeDir, which is the staging directory.
// `hide` false lists blank Sections and wrong editions too, for a caller asking whether the database can rebuild every entry.
export async function publishLibrary({ db, storeDir, blocklist, editions, remoteKeys = null, hide = true, ...rest }) {
  const file = path.join(storeDir, 'library.json');
  const existing = Object.hasOwn(rest, 'existing') ? rest.existing : (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
  if (remoteKeys && listingMissesLibrary(existing, remoteKeys, storeDir)) {
    throw new Error('refusing to publish: the Backblaze listing does not contain this library, and the local image files are not here. Nothing was written.');
  }
  if (remoteKeys && existing == null && [...remoteKeys.keys()].some((key) => key.startsWith('images/'))) {
    throw new Error('refusing to publish: Backblaze has images but no library.json to keep, and the staging directory has none. Nothing was written.');
  }
  const rows = await servableRows(db);
  const storeHas = (key) => Boolean(remoteKeys?.has(key)) || fs.existsSync(path.join(storeDir, key));
  // A done Version whose files are gone from staging and absent from B2 must not be dropped quietly.
  // blur_state is already 'done', so a later run will not cut the image again.
  if (remoteKeys) {
    const uncovered = rows.filter((row) => !storeHas(row.image_key_blurred) || !storeHas(row.image_key_public));
    if (uncovered.length) {
      throw new Error(`refusing to publish: ${uncovered.length} done Version(s) have image files neither in the staging directory nor on B2. Nothing was written.`);
    }
  }
  const { rows: blank } = hide ? await db.query('SELECT image_key FROM section_check WHERE blank') : { rows: [] };
  const { sameImageAsExisting, blankLeftOut, blankStillListed, wrongEditionLeftOut, wrongEditionStillListed, ...library } = buildLibrary(existing, rows, {
    blocklist, editions: hide ? editions : undefined, storeHas, icons: await iconsByDomain(db), blankKeys: new Set(blank.map((row) => row.image_key)),
  });
  fs.mkdirSync(storeDir, { recursive: true });
  writeAtomically(file, `${JSON.stringify(library)}\n`);
  const ours = library.screens.filter((screen) => screen.publishedBy === PUBLISHED_BY);
  return {
    store: storeDir,
    screens: library.screens.length,
    fromDataService: ours.length,
    versionsFromDataService: ours.reduce((sum, screen) => sum + screen.versions.length, 0),
    keptFromBefore: library.screens.length - ours.length,
    sameImageAsExisting,
    blankLeftOut,
    blankStillListed,
    wrongEditionLeftOut,
    wrongEditionStillListed,
  };
}
