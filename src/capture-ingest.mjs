// Reads one collector capture folder (results.json + shots/) and records its usable shots in Postgres.
// Each shot becomes Screen Versions with blur_state 'pending'; nothing here is ever public.
// The unblurred shot is copied into private storage so the Version outlives the capture folder.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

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

// The collector's own "blocked" rule (scripts/capture-batch.mjs isBlocked).
export function isBlockedRecord(record) {
  return Boolean(record.error || (record.status && record.status >= 400) || record.blockText
    || (record.textLen !== undefined && record.textLen < 200));
}

// The collector's device profiles (collector/page-capture.mjs VIEWPORTS). A shot can be wider than the viewport when the page overflows.
const DEVICE_PROFILE = { desktop: { cssWidth: 1440, deviceScaleFactor: 1 }, mobile: { cssWidth: 390, deviceScaleFactor: 2 } };

// Picks the shots worth recording. Returns { shots, skipped }.
// Skipped: probes, failed or blocked pages, every page of a site whose home failed, blocklisted and quarantined hosts.
export function usableShots(captureDir, { blocklist = new Set(), quarantine = new Set() } = {}) {
  const { sites = [], results = [] } = JSON.parse(fs.readFileSync(path.join(captureDir, 'results.json'), 'utf8'));
  const hardFailed = new Set(sites.filter((site) => site.hardFail || (site.mainBlocked && site.stealthBlocked !== false)).map((site) => site.site));
  const lastRecordOfFile = new Map();
  for (const record of results) {
    if (!['desktop', 'mobile'].includes(record.viewport)) continue;
    lastRecordOfFile.set(`${record.site}__${record.pageKind}__${record.viewport}.jpg`, record);
  }
  const shots = [];
  const skipped = [];
  for (const [file, record] of lastRecordOfFile) {
    const host = String(record.site).toLowerCase();
    const reason = inDomainList(blocklist, host) ? 'blocklisted'
      : inDomainList(quarantine, host) ? 'quarantined'
      : hardFailed.has(record.site) ? 'site failed'
      : isBlockedRecord(record) ? 'page blocked'
      : !['ok', 'clipped'].includes(record.shot) ? 'no shot'
      : !fs.existsSync(path.join(captureDir, 'shots', file)) ? 'shot file missing'
      : null;
    if (reason) skipped.push({ file, reason });
    else shots.push({ file, record });
  }
  return { shots, skipped };
}

function captureFacts(captureName, file, record, size, capturedAt, rawKey) {
  return {
    folder: captureName,
    file,
    site: record.site,
    pageKind: record.pageKind,
    url: record.url,
    finalUrl: record.finalUrl ?? null,
    title: record.title ?? null,
    lang: record.lang ?? null,
    status: record.status ?? null,
    shot: record.shot,
    viewport: record.viewport,
    device: { ...DEVICE_PROFILE[record.viewport], imageWidth: size.width, imageHeight: size.height },
    capturedAt,
    rawKey,
  };
}

// Records every usable shot of one capture folder. Safe to run again: a Version is keyed by capture_id.
// One shot = one transaction, so an interrupted ingest leaves whole shots or nothing.
export async function ingestCapture({ db, storage, captureDir, blocklist, quarantine }) {
  const captureName = path.basename(path.resolve(captureDir));
  const { shots, skipped } = usableShots(captureDir, { blocklist, quarantine });
  const report = { capture: captureName, shots: shots.length, newVersions: 0, alreadyIngested: 0, skipped, errors: [] };

  for (const { file, record } of shots) {
    try {
      const shotPath = path.join(captureDir, 'shots', file);
      const bytes = fs.readFileSync(shotPath);
      const size = jpegSize(bytes);
      const sha = createHash('sha256').update(bytes).digest('hex');
      const rawKey = `raw/${sha}.jpg`;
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
          const facts = { ...captureFacts(captureName, file, record, size, capturedAt, rawKey), tile: { ...tile, count: tiles.length } };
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
