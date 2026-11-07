// Runs scripts/run.mjs against fixture Websites and a test store, and reads back what it stored.
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function orchestratorEnv(store, fixtures, extraEnv) {
  return {
    ...process.env,
    DATABASE_URL: store.databaseUrl,
    STORAGE_DIR: store.storageDir,
    SITE_CONFIG_DIR: path.join(store.storageDir, 'site-config'), // inside the storage folder, so close() removes it
    CAPTURE_HOST_RESOLVER_RULES: fixtures.hostResolverRules,
    CAPTURE_DELAY_MS: '0',
    CAPTURE_SETTLE_MS: '0',
    ...extraEnv,
  };
}

const argsFor = (args) => ['scripts/run.mjs', '--seed', 'tests/fixtures/seed.jsonl', ...args];

// Resolves with { stdout, stderr } when the run exits 0; rejects otherwise.
export function runOrchestrator(store, fixtures, args = [], extraEnv = {}) {
  return promisify(execFile)('node', argsFor(args), {
    cwd: REPO, env: orchestratorEnv(store, fixtures, extraEnv), timeout: 300_000,
  });
}

// Starts the run without waiting, so a test can kill it part-way.
export function spawnOrchestrator(store, fixtures, args = [], extraEnv = {}) {
  return spawn('node', argsFor(args), { cwd: REPO, env: orchestratorEnv(store, fixtures, extraEnv), stdio: 'ignore' });
}

export async function screensOf(store, domain) {
  const { rows } = await store.db.query(
    `SELECT s.viewport, s.tile_index, v.image_key_full, v.tile_text, v.thai_ratio, pg.url
       FROM screen_version v
       JOIN screen s ON s.id = v.screen_id
       JOIN page pg ON pg.id = s.page_id
       JOIN product p ON p.id = pg.product_id
      WHERE p.domain = $1
      ORDER BY s.viewport, s.tile_index`,
    [domain],
  );
  return rows;
}

export async function lastRunReport(store) {
  const { rows } = await store.db.query('SELECT report FROM run ORDER BY id DESC LIMIT 1');
  return rows[0].report;
}
