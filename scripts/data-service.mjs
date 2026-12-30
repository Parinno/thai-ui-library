// Data service: collector captures -> Postgres -> tiles and images -> published store the gallery reads.
// No face detection: faces are published as captured (ADR 0004, 2026-11-07). The `blur` step keeps its name
// because the Version state and library.json field are still called blur_state / blurState.
//   node scripts/data-service.mjs ingest <capture folder>… [--name N]  record usable shots (blur_state 'pending');
//                                                            --name labels a single folder (default: its folder name)
//   node scripts/data-service.mjs blur [--limit N]           cut tiles and write full + public images for pending Versions
//   node scripts/data-service.mjs icons [--refresh]          fetch each Product's icon from its website into the published store
//                                                            (images/icons/<sha256>.png); failures are recorded, not fatal;
//                                                            a Product with an icon is skipped unless --refresh
//   node scripts/data-service.mjs publish                    rewrite library.json from 'done' Versions
//   node scripts/data-service.mjs upload                     copy the published store to Backblaze B2 (images first, library.json last)
//   node scripts/data-service.mjs cleanup --dry-run          list the local copies `run` would delete (needs B2)
//   node scripts/data-service.mjs run <capture folder>…      ingest, blur, icons, publish, upload when B2 is configured,
//                                                            then delete local raw shots and old capture shots that B2 and the
//                                                            database confirm are safe to lose (src/local-cleanup.mjs).
//                                                            run --dry-run only reports what that cleanup would delete.
//                                                            run --no-upload stops after publish: library.json stays in staging
//                                                            and nothing local is deleted (scripts/cloud-run.mjs uploads).
// Env (names only; defaults in brackets):
//   DATABASE_URL       Postgres [docker-compose database]
//   STORAGE_DIR        private storage for the whole-page shots [~/thai-ui-library-data/storage]
//   PUBLISHED_STORE    staging directory for files this run writes (required for blur, publish, run).
//                      New images and library.json land here, then upload sends what B2 does not have.
//                      Readers do not use this folder. It can be empty or missing at the start of a run.
//   PUBLISHER_DIR      folder holding the `publisher` package [this checkout]
//   PUBLISHER_PYTHON   Python with pillow [python3]
//   BLOCKLIST          comma-separated domain list files [data/blocklist.txt]
//   QUARANTINE         comma-separated domain list files [data/quarantine.txt]
//   SITE_EDITIONS      sites whose pages from any other address are not listed [data/site-editions.tsv]
//   DATA_SERVICE_ENV_FILE  file of KEY=value lines loaded first (the launchd plist sets it); variables already set win
//   B2_BUCKET, B2_ENDPOINT, B2_REGION, B2_KEY_ID, B2_APPLICATION_KEY   Backblaze B2 (ADR 0001). All unset: `run` skips the
//                      upload with a log line and `upload` fails. Some set: error. Never B2_MASTER_*.
//   B2_PREFIX          folder in the bucket for the published store [published/]
//   CAPTURES_DIR       folder of the collector's YYYY-MM-DD capture folders [~/thai-ui-library-data/captures]
//   COLLECTOR_STATE_DIR, DATA_SERVICE_STATE_DIR   where the cleanup reads the collector's run records and the after-collector
//                      status [~/thai-ui-library-data/state, ~/thai-ui-library-data/data-service]
//   KNOWN_SHOTS        comma-separated shot folders already in the library; byte-identical shots are skipped
//                      [~/thai-ui-library-data/captures/dry-run-20261106/shots, the sample's source]
// Exit codes: 0 ok, 1 error or problems reported (an upload failure is in report.upload.error), 2 usage, 4 nothing done: another data-service command holds the lock, or this machine is not the library's writer (src/writer.mjs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { DEFAULT_DATABASE_URL } from '../db/apply-schema.mjs';
import { loadEnvFileFromEnv } from '../src/env-file.mjs';
import { b2ConfigFromEnv, createB2Storage, createLocalFolderStorage } from '../src/storage.mjs';
import { ingestCapture, knownShotHashes } from '../src/capture-ingest.mjs';
import { loadDomainList } from '../src/domain-name.mjs';
import { blurPending } from '../src/blur-pending.mjs';
import { createIconFetcher } from '../src/icon-fetcher.mjs';
import { fillProductIcons } from '../src/product-icons.mjs';
import { parseCategoryOverrides } from '../src/seed-list-builder.mjs';
import { publishLibrary } from '../src/library-publish.mjs';
import { loadSiteEditions } from '../src/site-editions.mjs';
import { iconStorageWithCatalog, openPublishedRead } from '../src/published-catalog.mjs';
import { cleanupLocalCopies } from '../src/local-cleanup.mjs';
import { collectorRuns } from '../src/collector-state.mjs';
import { readJson } from '../src/json-file.mjs';
import { uploadPublishedStore } from '../src/published-store-upload.mjs';
import { MACHINE, MACHINE_LOCK, assertWriter, writerOf } from '../src/writer.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(os.homedir(), 'thai-ui-library-data');

loadEnvFileFromEnv();
const { positionals, values } = parseArgs({ allowPositionals: true, options: { limit: { type: 'string', default: '500' }, name: { type: 'string' }, refresh: { type: 'boolean', default: false }, 'dry-run': { type: 'boolean', default: false }, 'no-upload': { type: 'boolean', default: false } } });
const [command, ...captureDirs] = positionals;
if (!['ingest', 'blur', 'icons', 'publish', 'upload', 'cleanup', 'run'].includes(command) || (['ingest', 'run'].includes(command) && captureDirs.length === 0)) {
  console.error('usage: node scripts/data-service.mjs ingest|run <capture folder>… | blur [--limit N] | icons [--refresh] | publish | upload | cleanup --dry-run');
  process.exit(2);
}

if (command !== 'ingest' && !process.env.PUBLISHED_STORE) {
  console.error('[data-service] set PUBLISHED_STORE to the staging directory new images are written to');
  process.exit(2);
}

if (command === 'cleanup' && !values['dry-run']) {
  console.error('[data-service] cleanup on its own only reports (--dry-run); real deletion runs at the end of `run`, after a successful upload');
  process.exit(2);
}

const storageDir = path.resolve(process.env.STORAGE_DIR || path.join(DATA_ROOT, 'storage'));
const listFiles = (value, fallback) => (value ? value.split(',') : [fallback]).map((file) => path.resolve(file));
const config = {
  storage: createLocalFolderStorage(storageDir),
  storeDir: process.env.PUBLISHED_STORE && path.resolve(process.env.PUBLISHED_STORE),
  publisherDir: process.env.PUBLISHER_DIR || REPO_ROOT,
  python: process.env.PUBLISHER_PYTHON || 'python3',
  blocklist: loadDomainList(listFiles(process.env.BLOCKLIST, path.join(REPO_ROOT, 'data/blocklist.txt'))),
  quarantine: loadDomainList(listFiles(process.env.QUARANTINE, path.join(REPO_ROOT, 'data/quarantine.txt'))),
  overrides: parseCategoryOverrides(fs.readFileSync(path.join(REPO_ROOT, 'data/seed/category-overrides.txt'), 'utf8')),
  editions: loadSiteEditions(process.env.SITE_EDITIONS || path.join(REPO_ROOT, 'data/site-editions.tsv')),
  knownShotFolders: listFiles(process.env.KNOWN_SHOTS, path.join(DATA_ROOT, 'captures/dry-run-20261106/shots')),
};
if (values.name && captureDirs.length !== 1) {
  console.error('[data-service] --name labels one capture folder');
  process.exit(2);
}

let b2Config;
try {
  b2Config = b2ConfigFromEnv();
} catch (error) {
  console.error(`[data-service] ${error.message}`);
  process.exit(2);
}
if (['upload', 'cleanup'].includes(command) && !b2Config) {
  console.error(`[data-service] set B2_BUCKET, B2_ENDPOINT, B2_REGION, B2_KEY_ID and B2_APPLICATION_KEY to ${command}`);
  process.exit(2);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL || DEFAULT_DATABASE_URL });
await db.connect();
let exitCode = 0;
const publishedStorage = () => createB2Storage({ ...b2Config, prefix: process.env.B2_PREFIX || 'published/' });
// While the scheduled workflow is the writer, this machine does no work at all, so its captures wait. A failed read
// is left to the upload, which checks again right before library.json. The marker is read under the lock, so it cannot
// move while this run works.
const uploads = Boolean(b2Config) && ['upload', 'run'].includes(command) && !values['no-upload'];
try {
  const { rows: [lock] } = await db.query('SELECT pg_try_advisory_lock(hashtext($1)) AS got', [MACHINE_LOCK]);
  const writer = lock.got && uploads ? await writerOf(publishedStorage()).catch(() => MACHINE) : MACHINE;
  if (!lock.got) {
    console.error('[data-service] another data-service command holds the lock');
    exitCode = 4;
  } else if (writer !== MACHINE) {
    console.error(`[data-service] the library's writer is ${writer}, not this machine; nothing was done`);
    exitCode = 4;
  } else {
    const report = {};
    if (command === 'ingest' || command === 'run') {
      report.ingest = [];
      const knownHashes = knownShotHashes(config.knownShotFolders);
      for (const dir of captureDirs) {
        report.ingest.push(await ingestCapture({
          db, storage: config.storage, captureDir: path.resolve(dir), captureName: values.name,
          blocklist: config.blocklist, quarantine: config.quarantine, overrides: config.overrides, knownHashes,
        }));
      }
      if (report.ingest.some((r) => r.errors.length)) exitCode = 1;
    }
    if (command === 'blur' || command === 'run') {
      report.blur = await blurPending({ db, storage: config.storage, storeDir: config.storeDir, python: config.python, publisherDir: config.publisherDir, limit: Number(values.limit) });
      if (report.blur.failed || report.blur.stillPending) exitCode = 1;
    }
    // One listing of the published prefix for icons, publish, upload and cleanup. A failure here
    // must not rewrite library.json: a cap or a bad prefix would otherwise drop Screens on the next upload.
    let remote = null;
    let remoteError = null;
    const wantsRemote = Boolean(b2Config) && ['icons', 'publish', 'upload', 'cleanup', 'run'].includes(command);
    if (wantsRemote) {
      try {
        const storage = publishedStorage();
        remote = { storage, ...(await openPublishedRead({ storage, storeDir: config.storeDir })) };
        report.published = { listRequests: 1, objects: remote.listed.size, library: remote.librarySource };
      } catch (error) {
        remoteError = error;
        const message = `${error.name}: ${error.message}`;
        console.error(`[data-service] published store: ${message}`);
        report.published = { error: message };
        if (command === 'upload' || command === 'run') report.upload = { error: message };
        exitCode = 1;
      }
    }
    if ((command === 'icons' || command === 'run') && !remoteError) {
      const iconOptions = {
        db, iconStorage: iconStorageWithCatalog(config.storeDir, remote?.listed ?? null), storeDir: config.storeDir, blocklist: config.blocklist,
        fetchIcon: createIconFetcher(), refresh: values.refresh,
      };
      if (remote) iconOptions.library = remote.existing ?? { products: [], screens: [] };
      report.icons = await fillProductIcons(iconOptions);
    }
    if ((command === 'publish' || command === 'run') && !remoteError) {
      try {
        const publishOptions = { db, storeDir: config.storeDir, blocklist: config.blocklist, editions: config.editions, remoteKeys: remote?.listed ?? null };
        if (remote) publishOptions.existing = remote.existing;
        report.publish = await publishLibrary(publishOptions);
      } catch (error) {
        remoteError = error;
        console.error(`[data-service] publish failed: ${error.name}: ${error.message}`);
        report.publish = { error: `${error.name}: ${error.message}` };
        exitCode = 1;
      }
    }
    if ((command === 'upload' || command === 'run') && !remoteError) {
      if (values['no-upload']) {
        report.upload = { skipped: '--no-upload' };
      } else if (!b2Config) {
        console.error('[data-service] upload skipped: no B2 environment variables set');
        report.upload = { skipped: 'no B2 environment variables set' };
      } else {
        try {
          report.upload = await uploadPublishedStore({
            storage: remote.storage, storeDir: config.storeDir, listed: remote.listed, beforeLibrary: () => assertWriter(remote.storage, MACHINE),
          });
        } catch (error) {
          console.error(`[data-service] upload failed: ${error.name}: ${error.message}`);
          report.upload = { error: `${error.name}: ${error.message}` };
          exitCode = 1;
        }
      }
    }
    // Local copies are deleted only when this same run's upload went through; a skipped, refused or failed upload leaves them all.
    const uploadSucceeded = report.upload && !report.upload.error && !report.upload.skipped;
    if (!remoteError && (command === 'cleanup' || (command === 'run' && uploadSucceeded))) {
      try {
        const collectorStateDir = path.resolve(process.env.COLLECTOR_STATE_DIR || path.join(DATA_ROOT, 'state'));
        const dataServiceStateDir = path.resolve(process.env.DATA_SERVICE_STATE_DIR || path.join(DATA_ROOT, 'data-service'));
        report.cleanup = await cleanupLocalCopies({
          db, bucket: remote.storage, storageDir, storeDir: config.storeDir,
          capturesDir: path.resolve(process.env.CAPTURES_DIR || path.join(DATA_ROOT, 'captures')),
          runs: collectorRuns(collectorStateDir),
          status: readJson(path.join(dataServiceStateDir, 'after-collector.json'), { runs: {} }),
          knownShotFolders: config.knownShotFolders,
          dryRun: values['dry-run'],
          listed: remote.listed,
        });
        if (report.cleanup.errors.length) exitCode = 1;
      } catch (error) {
        console.error(`[data-service] cleanup failed: ${error.name}: ${error.message}`);
        report.cleanup = { error: `${error.name}: ${error.message}` };
        exitCode = 1;
      }
    } else if (command === 'run' && !remoteError && !values['no-upload']) {
      console.error('[data-service] local cleanup skipped: the upload did not succeed');
    }
    console.log(JSON.stringify(report, null, 1));
  }
} finally {
  await db.end();
}
process.exit(exitCode);
