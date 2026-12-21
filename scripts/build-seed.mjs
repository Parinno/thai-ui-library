// Builds the run's Product list from CrUX Thailand + seed clusters and saves it to Postgres.
//   node scripts/build-seed.mjs [--crux <file.csv[.gz]>] [--crux-dir <dir>] [--out <products.jsonl>]
//                              [--source-addresses <addresses.jsonl>] [--dry-run] [--scan-limit <n>]
// Without --crux, downloads the latest monthly Thailand top list from github.com/zakird/crux-top-lists
// (public CrUX data, CC BY 4.0, no account needed) into --crux-dir (default data/seed/crux/).
// Env: DATABASE_URL (default: docker-compose database)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { DEFAULT_DATABASE_URL } from '../db/apply-schema.mjs';
import { createStore } from '../src/store.mjs';
import { createHttpProbe } from '../src/origin-probe.mjs';
import {
  CATEGORIES, buildSeedList, parseCruxCsv, parseDomainList, parseCategoryOverrides, parseSeedEntries,
} from '../src/seed-list-builder.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(REPO_ROOT, 'data');
const { values } = parseArgs({
  options: {
    crux: { type: 'string' },
    'crux-dir': { type: 'string', default: path.join(DATA, 'seed/crux') },
    seeds: { type: 'string', default: path.join(DATA, 'seed/clusters.jsonl') },
    blocklist: { type: 'string', default: path.join(DATA, 'blocklist.txt') },
    overrides: { type: 'string', default: path.join(DATA, 'seed/category-overrides.txt') },
    out: { type: 'string' },
    'source-addresses': { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    'scan-limit': { type: 'string', default: '6000' },
    concurrency: { type: 'string', default: '24' },
  },
});

const readIfExists = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
const readCsv = (file) => {
  const bytes = fs.readFileSync(file);
  return (file.endsWith('.gz') ? zlib.gunzipSync(bytes) : bytes).toString('utf8');
};

async function downloadLatestThailandList() {
  const dir = path.resolve(values['crux-dir']);
  fs.mkdirSync(dir, { recursive: true });
  const now = new Date();
  for (let back = 0; back < 6; back++) {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7).replace('-', '');
    const file = path.join(dir, `th-${month}.csv.gz`);
    if (fs.existsSync(file)) return file;
    const response = await fetch(`https://raw.githubusercontent.com/zakird/crux-top-lists/main/data/country/th/${month}.csv.gz`);
    if (!response.ok) continue;
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    return file;
  }
  throw new Error('no CrUX Thailand list found for the last 6 months; pass --crux <file>');
}

const cruxFile = values.crux ? path.resolve(values.crux) : await downloadLatestThailandList();
console.log(`CrUX list: ${path.relative(REPO_ROOT, cruxFile)}`);

const sourceAddresses = [];
const products = await buildSeedList({
  cruxOrigins: parseCruxCsv(readCsv(cruxFile)),
  seedEntries: parseSeedEntries(readIfExists(values.seeds)),
  blocklist: parseDomainList(readIfExists(values.blocklist)),
  overrides: parseCategoryOverrides(readIfExists(values.overrides)),
  probe: createHttpProbe(),
  scanLimit: Number(values['scan-limit']),
  concurrency: Number(values.concurrency),
  onSourceAddress: (found) => sourceAddresses.push(found),
  onProgress: ({ scanned, of, probeErrors }) => {
    if (scanned % 240 === 0 || scanned === of) console.log(`probed ${scanned}/${of} (${probeErrors} probe errors skipped)`);
  },
});

for (const category of CATEGORIES) {
  const inCategory = products.filter((p) => p.category === category);
  console.log(`${category.padEnd(24)} ${String(inCategory.length).padStart(4)}  (seed ${inCategory.filter((p) => p.source === 'seed').length})`);
}
console.log(`total ${products.length}`);

const writeJsonLines = (file, rows) => fs.writeFileSync(path.resolve(file), rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
if (values.out) writeJsonLines(values.out, products);
if (values['source-addresses']) writeJsonLines(values['source-addresses'], sourceAddresses);

if (!values['dry-run']) {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL || DEFAULT_DATABASE_URL });
  await db.connect();
  try {
    const store = createStore(db);
    for (const product of products) await store.saveSeedProduct(product);
    console.log(`saved ${products.length} Products`);
  } finally {
    await db.end();
  }
}
