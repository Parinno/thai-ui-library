// Records, once for every Section image not judged yet, whether it is blank (table section_check). New images are
// judged by the data service's blur step; this is for the ones published before it did. It deletes nothing and does
// not publish: the next publish leaves the blank ones out. Run it again to pick up any that could not be read.
//   node scripts/check-blank-sections.mjs [--store <published store folder with library.json>]
// An image is read from the store folder, or else from the public gallery's CDN. A CDN failure is not retried, and
// the run stops after several in a row; an image
// the gallery simply does not have is counted as missing and does not stop it. Env: DATABASE_URL, PUBLISHED_STORE (same as the data service).
// Exit codes: 0 every image that exists was judged, 1 some could not be read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { applySchema, DEFAULT_DATABASE_URL } from '../db/apply-schema.mjs';
import { recordSectionCheck } from '../src/blank-section.mjs';
import { readCdnImage } from '../src/cdn-image.mjs';

const CONCURRENCY = 4;
const MAX_FAILURES_IN_A_ROW = 5;

const { values } = parseArgs({ options: { store: { type: 'string' } } });
const storeDir = values.store || process.env.PUBLISHED_STORE || path.join(os.homedir(), 'thai-ui-library-data/published-sample');
const databaseUrl = process.env.DATABASE_URL || DEFAULT_DATABASE_URL;

await applySchema(databaseUrl);
const db = new pg.Pool({ connectionString: databaseUrl, max: CONCURRENCY });
try {
  const library = JSON.parse(fs.readFileSync(path.join(storeDir, 'library.json'), 'utf8'));
  const { rows } = await db.query("SELECT image_key_public AS key FROM screen_version WHERE blur_state = 'done' AND image_key_public IS NOT NULL");
  const { rows: judged } = await db.query('SELECT image_key FROM section_check');
  const known = new Set(judged.map((row) => row.image_key));
  const listed = library.screens.flatMap((screen) => screen.versions.map((version) => version.imageKeyPublic));
  const wanted = [...new Set([...listed, ...rows.map((row) => row.key)])].filter((key) => key && !known.has(key));

  const report = { wanted: wanted.length, fromStore: 0, fromCdn: 0, blank: 0, missing: 0, unread: 0 };
  let next = 0;
  let failuresInARow = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < wanted.length && failuresInARow < MAX_FAILURES_IN_A_ROW) {
      const key = wanted[next++];
      try {
        const file = path.join(storeDir, key);
        const local = fs.existsSync(file);
        const bytes = local ? fs.readFileSync(file) : await readCdnImage(key);
        if (!bytes) {
          report.missing++;
          console.error(`[check-blank] ${key}: not in the gallery`);
          continue;
        }
        if (await recordSectionCheck(db, key, bytes)) report.blank++;
        report[local ? 'fromStore' : 'fromCdn']++;
        if (!local) failuresInARow = 0;
      } catch (error) {
        report.unread++;
        failuresInARow++;
        console.error(`[check-blank] ${key}: ${error.message}`);
      }
    }
  }));
  report.notTried = wanted.length - Math.min(next, wanted.length);
  console.log(JSON.stringify(report));
  if (report.unread || report.notTried) process.exitCode = 1;
} finally {
  await db.end();
}
