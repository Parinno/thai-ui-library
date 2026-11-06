// Runs the orchestrator CLI against fixture Websites and reads back what it stored.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function runOrchestrator({ store, fixtures, env = {} }, ...domains) {
  await promisify(execFile)('node', ['scripts/run.mjs', '--seed', 'tests/fixtures/seed.jsonl', '--only', domains.join(',')], {
    cwd: REPO,
    env: {
      ...process.env,
      DATABASE_URL: store.databaseUrl,
      STORAGE_DIR: store.storageDir,
      CAPTURE_HOST_RESOLVER_RULES: fixtures.hostResolverRules,
      CAPTURE_DELAY_MS: '0',
      CAPTURE_SETTLE_MS: '0',
      ...env,
    },
    timeout: 300_000,
  });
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
