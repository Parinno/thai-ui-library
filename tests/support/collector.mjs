// The collector as the tests start it: one folder per run holds its queue, output and state, every run gets the same
// stand-in settings, and each test's own settings go on top.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { REPO } from './repo.mjs';

export const COLLECT_SCRIPT = path.join(REPO, 'collector/collect.mjs');

// The environment of a run whose queue, output and state live in `dir`. `overrides` win over the defaults.
export function collectorEnvFor(dir, overrides = {}) {
  return {
    ...process.env,
    QUEUE_FILE: path.join(dir, 'queue.jsonl'),
    CAPTURE_OUT: path.join(dir, 'out'),
    CAPTURE_STATE_DIR: path.join(dir, 'state'),
    SITE_EDITIONS: '/dev/null',
    PLAYWRIGHT_DIR: REPO,
    BLOCKLIST: path.join(REPO, 'data/blocklist.txt'),
    QUARANTINE: '',
    MIN_FREE_GB: '0',
    ...overrides,
  };
}

// Runs the collector on `dir` and waits for it. An exit code in `okCodes` is a normal end of the run; any other failure throws.
export async function runCollector(dir, overrides = {}, okCodes = []) {
  await promisify(execFile)(process.execPath, [COLLECT_SCRIPT], { env: collectorEnvFor(dir, overrides) })
    .catch((error) => { if (!okCodes.includes(error.code)) throw error; });
}

// What a run wrote under `dir`, each file parsed as JSON; null where the run wrote none.
export function readState(dir) {
  const read = (file) => (fs.existsSync(path.join(dir, file)) ? JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) : null);
  return { run: read('state/last-run.json'), ledger: read('state/captured-hosts.json'), results: read('out/results.json') };
}

// Closes what a page test started: its browser, its stand-in site and its run folder.
export async function closePageStand({ browser, server, dir }) {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
