// Run orchestrator entry point.
//   node scripts/run.mjs --only <domain,…> [--seed <file.jsonl>]
// Env:
//   DATABASE_URL                 Postgres (default: docker-compose database)
//   STORAGE_DIR                  local image folder (default: ~/thai-ui-library-data/storage)
//   SITE_CONFIG_DIR              per-site YAML overrides (default: capture/sites)
//   CAPTURE_DELAY_MS             pause between pages (default 3000)
//   CAPTURE_SETTLE_MS            wait after load (default 2500)
//   CAPTURE_HOST_RESOLVER_RULES  Chromium host mapping (tests point fixture domains at a local server)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { DEFAULT_DATABASE_URL } from '../db/apply-schema.mjs';
import { createLocalFolderStorage } from '../src/storage.mjs';
import { createStore } from '../src/store.mjs';
import { runCapture } from '../src/run-orchestrator.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: {
    only: { type: 'string' },
    seed: { type: 'string', default: path.join(REPO_ROOT, 'data/seed/queue.jsonl') },
  },
});
if (!values.only) {
  console.error('usage: node scripts/run.mjs --only <domain,…> [--seed <file.jsonl>]');
  process.exit(2);
}

const domainOf = (url) => new URL(url).hostname.replace(/^www\./, '').toLowerCase();

// Seed lines are {"url", "source"} JSON or a bare URL, as in data/seed/queue.jsonl.
function readSeed(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      let entry;
      try { entry = JSON.parse(line); } catch { entry = { url: line }; }
      const url = /^https?:\/\//i.test(entry.url) ? entry.url : `https://${entry.url}`;
      return { domain: domainOf(url), homeUrl: url, source: entry.source || 'seed' };
    });
}

const seed = readSeed(path.resolve(values.seed));
const products = values.only.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean)
  .map((domain) => seed.find((p) => p.domain === domain) || { domain, homeUrl: `https://${domain}/`, source: 'seed' });

const db = new pg.Client({ connectionString: process.env.DATABASE_URL || DEFAULT_DATABASE_URL });
await db.connect();
try {
  const report = await runCapture({
    products,
    store: createStore(db),
    storage: createLocalFolderStorage(process.env.STORAGE_DIR || path.join(os.homedir(), 'thai-ui-library-data/storage')),
    siteConfigDir: process.env.SITE_CONFIG_DIR || path.join(REPO_ROOT, 'capture/sites'),
    delayMs: Number(process.env.CAPTURE_DELAY_MS ?? 3000),
    settleMs: Number(process.env.CAPTURE_SETTLE_MS ?? 2500),
    hostResolverRules: process.env.CAPTURE_HOST_RESOLVER_RULES,
  });
  console.log(JSON.stringify(report, null, 1));
} finally {
  await db.end();
}
