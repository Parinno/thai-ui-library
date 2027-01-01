// Weekly seed refresh: runs the seed builder (dry run, no Postgres) and appends its new hosts to the capture queue.
//   node scripts/refresh-seed-queue.mjs [--queue <queue.jsonl>] [--blocklist <file>] [--seeds <file>]
//                                       [--overrides <file>] [--crux-dir <dir>] [--crux <file.csv[.gz]>]
// The collector reads the queue once at the start of a run, and the file is replaced by rename, so a refresh
// during a collector run does not disturb it and needs no capture lock.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseDomainList, parseSeedEntries } from '../src/seed-list-builder.mjs';
import { mergeIntoQueue } from '../src/seed-queue-merge.mjs';
import { writeFileAtomically } from '../src/json-file.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_HOME = path.join(os.homedir(), 'thai-ui-library-data');
const { values } = parseArgs({
  options: {
    queue: { type: 'string', default: path.join(DATA_HOME, 'seed/queue.jsonl') },
    blocklist: { type: 'string', default: path.join(HERE, '../data/blocklist.txt') },
    seeds: { type: 'string' },
    overrides: { type: 'string' },
    'crux-dir': { type: 'string', default: path.join(DATA_HOME, 'seed/crux') },
    crux: { type: 'string' },
  },
});

const queueFile = path.resolve(values.queue);
if (!fs.existsSync(queueFile)) throw new Error(`queue not found: ${queueFile}; copy data/seed/queue.jsonl there first`);

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-refresh-'));
try {
  const productsFile = path.join(scratch, 'products.jsonl');
  const addressesFile = path.join(scratch, 'source-addresses.jsonl');
  const builderArgs = ['--dry-run', '--out', productsFile, '--source-addresses', addressesFile, '--blocklist', path.resolve(values.blocklist), '--crux-dir', path.resolve(values['crux-dir'])];
  for (const name of ['seeds', 'overrides', 'crux']) if (values[name]) builderArgs.push(`--${name}`, path.resolve(values[name]));
  // Name lookups share 4 threads unless this says otherwise when the process starts. With 24 probes at once, a few names that are
  // slow to look up hold up the rest until their time limit, and sites that do answer are lost.
  const env = { ...process.env, UV_THREADPOOL_SIZE: '32' };
  execFileSync(process.execPath, [path.join(HERE, 'build-seed.mjs'), ...builderArgs], { stdio: 'inherit', env });

  const products = parseSeedEntries(fs.readFileSync(productsFile, 'utf8'));
  const sourceAddresses = parseSeedEntries(fs.readFileSync(addressesFile, 'utf8'));
  const queueText = fs.readFileSync(queueFile, 'utf8');
  const blocklist = parseDomainList(fs.readFileSync(path.resolve(values.blocklist), 'utf8'));
  const { text, added, readdressed } = mergeIntoQueue({ queueText, products, sourceAddresses, blocklist });
  const before = queueText.split('\n').filter(Boolean).length;
  if (added.length || readdressed) writeFileAtomically(queueFile, text);
  console.log(`queue ${queueFile}: ${before} lines before, ${before + added.length} after, ${added.length} added from ${products.length} Products, ${readdressed} given a source address`);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}
