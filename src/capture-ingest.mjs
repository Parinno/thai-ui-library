// Reads one collector capture folder (results.json + shots/) and records its usable shots in Postgres.
// Each shot becomes Screen Versions with blur_state 'pending'; nothing here is ever public.
// The unblurred shot is copied into private storage so the Version outlives the capture folder.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EXCLUDED, excludedReason } from './category-rules.mjs';

// Same rule as the published sample (gallery-mvp publisher/screen_cutter.py), in image pixels.
export const TILE_HEIGHT = 2576;
export const MAX_TILES = { desktop: 4, mobile: 6 };
export const MIN_TAIL_HEIGHT = 400;

export function planTiles(imageHeight, viewport) {
  const tiles = [];
  for (let top = 0; top < imageHeight && tiles.length < MAX_TILES[viewport]; top += TILE_HEIGHT) {
    const height = Math.min(TILE_HEIGHT, imageHeight - top);
    if (tiles.length > 0 && height < MIN_TAIL_HEIGHT) break;
    tiles.push({ tileIndex: tiles.length, top, height });
  }
  return tiles;
}

// Width and height from a JPEG's start-of-frame marker.
export function jpegSize(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('not a JPEG');
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) throw new Error('JPEG marker expected');
    const marker = bytes[offset + 1];
    const length = bytes.readUInt16BE(offset + 2);
    const isStartOfFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isStartOfFrame) return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    offset += 2 + length;
  }
  throw new Error('JPEG has no frame size');
}

export function loadDomainList(files) {
  const domains = new Set();
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const domain = line.replace(/#.*$/, '').trim().toLowerCase();
      if (domain) domains.add(domain);
    }
  }
  return domains;
}

// A listed domain covers its subdomains too, as in the collector.
export function inDomainList(list, host) {
  return [...list].some((domain) => host === domain || host.endsWith(`.${domain}`));
}

// The collector's own "blocked" rule (collector/page-capture.mjs isBlocked).
export function isBlockedRecord(record) {
  const designed = record.emptyPage === 'not-found' && [404, 410].includes(record.status);
  const thin = record.emptyPage ? record.linkCount === 0 : record.textLen !== undefined && record.textLen < 200;
  return Boolean(record.error || (record.status >= 400 && !designed) || record.blockText || record.cssFailed || record.loadError || thin);
}

// The collector's device profiles (collector/page-capture.mjs VIEWPORTS). A shot can be wider than the viewport when the page overflows.
const DEVICE_PROFILE = { desktop: { cssWidth: 1440, deviceScaleFactor: 1 }, mobile: { cssWidth: 390, deviceScaleFactor: 2 } };

// Why the exclusion rule drops a site, judged on its domain and home page. A line in the category override file
// decides instead of the rule, either way: it is how a wrongly dropped site is let back in.
function exclusionOf(host, reading, overrides) {
  const listed = Object.keys(overrides).find((domain) => inDomainList([domain], host));
  if (listed) return overrides[listed] === EXCLUDED ? 'category override' : null;
  return excludedReason({ domain: host, ...reading });
}

// Picks the shots worth recording. Returns { shots, skipped }.
// Skipped: probes, failed or blocked pages, every page of a site whose home failed, blocklisted and quarantined hosts, and sites
// the exclusion rule drops, so no Screen is ever cut from them.
export function usableShots(captureDir, { blocklist = new Set(), quarantine = new Set(), overrides = {} } = {}) {
  const { sites = [], results = [] } = JSON.parse(fs.readFileSync(path.join(captureDir, 'results.json'), 'utf8'));
  const hardFailed = new Set(sites.filter((site) => site.hardFail || (site.mainBlocked && site.stealthBlocked !== false)).map((site) => site.site));
  const lastRecordOfFile = new Map();
  for (const record of results) {
    if (!['desktop', 'mobile'].includes(record.viewport)) continue;
    lastRecordOfFile.set(`${record.site}__${record.pageKind}__${record.viewport}.jpg`, record);
  }
  // the collector's home reading; a capture folder written before it was kept has only the home page's record
  const readings = new Map();
  for (const record of results) if (record.pageKind === 'home' && record.title) readings.set(record.site, record);
  for (const { site, homeReading } of sites) if (homeReading?.title) readings.set(site, homeReading);
  const exclusions = new Map();
  const excluded = (site) => {
    if (!exclusions.has(site)) exclusions.set(site, exclusionOf(String(site).toLowerCase(), readings.get(site), overrides));
    return exclusions.get(site);
  };
  const shots = [];
  const skipped = [];
  for (const [file, record] of lastRecordOfFile) {
    const host = String(record.site).toLowerCase();
    const reason = inDomainList(blocklist, host) ? 'blocklisted'
      : inDomainList(quarantine, host) ? 'quarantined'
      : hardFailed.has(record.site) ? 'site failed'
      : excluded(record.site) ? `excluded: ${excluded(record.site)}`
      : isBlockedRecord(record) ? 'page blocked'
      : !['ok', 'clipped'].includes(record.shot) ? 'no shot'
      : !fs.existsSync(path.join(captureDir, 'shots', file)) ? 'shot file missing'
      : null;
    if (reason) skipped.push({ file, reason });
    else shots.push({ file, record, home: readings.get(record.site) });
  }
  return { shots, skipped };
}

// sha256 of every .jpg in the given folders: shots that already reached the library another way
// (the published sample was cut from captures/dry-run-20261106/shots). Byte-identical new shots are skipped.
export function knownShotHashes(folders) {
  const hashes = new Set();
  for (const folder of folders) {
    if (!fs.existsSync(folder)) continue;
    for (const file of fs.readdirSync(folder)) {
      if (file.endsWith('.jpg')) hashes.add(createHash('sha256').update(fs.readFileSync(path.join(folder, file))).digest('hex'));
    }
  }
  return hashes;
}

// The library lists a page by its title. A not-found page's own is often empty or the site's name, which reads like any
// other page, so the pages captured empty on purpose are named for what they are.
const EMPTY_PAGE_TITLES = { 'not-found': '404 Not Found', 'empty-cart': 'Empty cart' };
export const pageTitleOf = (record) => EMPTY_PAGE_TITLES[record.emptyPage] ?? record.title ?? null;

// The words the naming rules read: the menu entry that led to the page, and what the home page calls the site.
// Both are null for a capture made before they were kept.
function namingWords(record, home) {
  const names = home?.siteNames ?? record.siteNames;
  const has = names && Object.values(names).some((value) => (Array.isArray(value) ? value.length : value));
  return { menu: record.menu ?? null, siteNames: has ? names : null };
}

function captureFacts(captureName, captureDir, file, record, size, capturedAt, rawKey, home) {
  return {
    folder: captureName,
    folderPath: path.resolve(captureDir),
    file,
    site: record.site,
    pageKind: record.pageKind,
    edition: record.edition ?? null,
    url: record.url,
    finalUrl: record.finalUrl ?? null,
    title: pageTitleOf(record),
    lang: record.lang ?? null,
    status: record.status ?? null,
    shot: record.shot,
    emptyPage: record.emptyPage ?? null,
    ...namingWords(record, home),
    viewport: record.viewport,
    device: { ...DEVICE_PROFILE[record.viewport], imageWidth: size.width, imageHeight: size.height },
    capturedAt,
    rawKey,
  };
}

// Records every usable shot of one capture folder. Safe to run again: a Version is keyed by capture_id.
// One shot = one transaction, so an interrupted ingest leaves whole shots or nothing.
// captureName defaults to the folder name (the collector's YYYY-MM-DD); pass one when the folder is a generic "out".
// knownHashes: see knownShotHashes. A shot whose bytes are already ingested from another capture is skipped too.
export async function ingestCapture({ db, storage, captureDir, captureName = path.basename(path.resolve(captureDir)), blocklist, quarantine, overrides, knownHashes = new Set() }) {
  const { shots, skipped } = usableShots(captureDir, { blocklist, quarantine, overrides });
  const report = { capture: captureName, folder: path.resolve(captureDir), shots: shots.length, newVersions: 0, alreadyIngested: 0, skipped, errors: [] };

  for (const { file, record, home } of shots) {
    try {
      const shotPath = path.join(captureDir, 'shots', file);
      const bytes = fs.readFileSync(shotPath);
      const size = jpegSize(bytes);
      const sha = createHash('sha256').update(bytes).digest('hex');
      const rawKey = `raw/${sha}.jpg`;
      if (knownHashes.has(sha)) {
        report.skipped.push({ file, reason: 'same bytes as an already published shot' });
        continue;
      }
      const { rows: sameBytes } = await db.query(
        `SELECT capture->>'folder' AS folder FROM screen_version WHERE image_key_full = $1 AND capture_id IS NOT NULL AND capture->>'folder' <> $2 LIMIT 1`,
        [rawKey, captureName],
      );
      if (sameBytes.length) {
        report.skipped.push({ file, reason: `same bytes already ingested from ${sameBytes[0].folder}` });
        continue;
      }
      const capturedAt = fs.statSync(shotPath).mtime.toISOString();
      const tiles = planTiles(size.height, record.viewport);
      await storage.put(rawKey, bytes, 'image/jpeg');

      await db.query('BEGIN');
      try {
        const { rows: [product] } = await db.query(
          `INSERT INTO product (name, domain, source) VALUES ($1, $1, 'capture')
           ON CONFLICT (domain) DO UPDATE SET source = coalesce(product.source, EXCLUDED.source) RETURNING id`,
          [record.site],
        );
        const { rows: [page] } = await db.query(
          `INSERT INTO page (product_id, url) VALUES ($1, $2)
           ON CONFLICT (product_id, url) DO UPDATE SET url = EXCLUDED.url RETURNING id`,
          [product.id, record.url],
        );
        for (const tile of tiles) {
          const { rows: [screen] } = await db.query(
            `INSERT INTO screen (page_id, viewport, tile_index) VALUES ($1, $2, $3)
             ON CONFLICT (page_id, viewport, tile_index) DO UPDATE SET tile_index = EXCLUDED.tile_index RETURNING id`,
            [page.id, record.viewport, tile.tileIndex],
          );
          const captureId = `${captureName}/${file}@${sha.slice(0, 12)}#t${tile.tileIndex}`;
          const facts = { ...captureFacts(captureName, captureDir, file, record, size, capturedAt, rawKey, home), tile: { ...tile, count: tiles.length } };
          const { rowCount } = await db.query(
            `INSERT INTO screen_version (screen_id, captured_at, image_key_full, capture_id, capture)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (capture_id) WHERE capture_id IS NOT NULL DO NOTHING`,
            [screen.id, capturedAt, rawKey, captureId, facts],
          );
          if (rowCount) report.newVersions++;
          else report.alreadyIngested++;
        }
        await db.query('COMMIT');
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      }
    } catch (error) {
      report.errors.push({ file, error: error.message.split('\n')[0] });
    }
  }
  return report;
}
