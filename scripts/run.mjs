// Run orchestrator entry point, for launchd (monthly) and manual runs.
//   node scripts/run.mjs [--only <domain,…>] [--stage <name>] [--seed <file.jsonl>]
//   --only   limit the run to these domains (default: every Product in the seed)
//   --stage  run one stage for every pending Product and leave the run open
// Starting again after a kill resumes the unfinished run with the same --only.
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
import { runPipeline, STAGES } from '../src/run-orchestrator.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: {
    only: { type: 'string' },
    stage: { type: 'string' },
    seed: { type: 'string', default: path.join(REPO_ROOT, 'data/seed/queue.jsonl') },
  },
});
if (values.stage && !STAGES.includes(values.stage)) {
  console.error(`unknown stage "${values.stage}"; stages: ${STAGES.join(', ')}`);
  console.error('usage: node scripts/run.mjs [--only <domain,…>] [--stage <name>] [--seed <file.jsonl>]');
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
const only = values.only
  ? [...new Set(values.only.split(',').map((d) => d.trim().toLowerCase()).filter(Boolean))].sort()
  : null;
const products = only
  ? only.map((domain) => seed.find((p) => p.domain === domain) || { domain, homeUrl: `https://${domain}/`, source: 'seed' })
  : seed.filter((product, index) => seed.findIndex((p) => p.domain === product.domain) === index);

const db = new pg.Client({ connectionString: process.env.DATABASE_URL || DEFAULT_DATABASE_URL });
await db.connect();
try {
  const report = await runPipeline({
    products,
    only,
    stage: values.stage ?? null,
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
