// Runs scripts/run.mjs against fixture Websites and a test store.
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
    cwd: REPO, env: orchestratorEnv(store, fixtures, extraEnv), timeout: 120_000,
  });
}

// Starts the run without waiting, so a test can kill it part-way.
export function spawnOrchestrator(store, fixtures, args = [], extraEnv = {}) {
  return spawn('node', argsFor(args), { cwd: REPO, env: orchestratorEnv(store, fixtures, extraEnv), stdio: 'ignore' });
}
