// After-collector ticks: finished collector runs -> `data-service run`, with lock, status and retry.
// Uses its own test database and temporary folders; never the dev database or the real collector state.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { freshTestStore } from './support/test-store.mjs';
import { REPO } from './support/orchestrator.mjs';
import { captureNameOf, classifyOutcome, MAX_ATTEMPTS, planWork, recordOutcome, summarize } from '../src/after-collector.mjs';

const FIXTURE = path.join(REPO, 'tests/fixtures/capture/2026-11-08');
const DATA_ROOT = path.join(os.homedir(), 'thai-ui-library-data');
const PUBLISHER_DIR = process.env.PUBLISHER_DIR || path.join(DATA_ROOT, 'tooling/publisher-e4546fc');
const canBlur = Boolean(process.env.PUBLISHER_PYTHON) && fs.existsSync(path.join(PUBLISHER_DIR, 'publisher'));
const NOW = new Date('2026-11-08T03:00:00Z');

const runRecord = (runId, out, extra = {}) => ({
  runId, status: 'success', endedAt: '2026-11-08T02:50:00Z', counts: { captured: 2 },
  config: { out, blocklists: [], quarantine: null }, ...extra,
});

test('planWork takes finished runs with shots, groups runs of one folder, and leaves the rest', () => {
  const runs = [
    runRecord('a', '/c/2026-11-08'),
    runRecord('b', '/c/2026-11-08', { config: { out: '/c/2026-11-08', blocklists: ['/bl.txt'], quarantine: '/q.txt' } }),
    runRecord('running', '/c/2026-11-08', { status: 'running', endedAt: null }),
    runRecord('empty', '/c/2026-11-08', { status: 'empty', counts: { captured: 0 } }),
    runRecord('dry', '/data/captures/dry-run-20261106'),
    runRecord('done-before', '/c/2026-11-07'),
    runRecord('backing-off', '/c/2026-11-06'),
  ];
  const status = { runs: { 'done-before': { state: 'done' }, 'backing-off': { state: 'retrying', nextTryAt: '2026-11-08T03:10:00Z' } } };
  const { work, waiting, notes } = planWork({ runs, status, now: NOW, busy: null, excludedShotFolders: ['/data/captures/dry-run-20261106/shots'] });
  assert.deepEqual(work, [{ out: '/c/2026-11-08', name: '2026-11-08', runIds: ['a', 'b'], blocklists: ['/bl.txt'], quarantine: ['/q.txt'] }]);
  assert.deepEqual(waiting, []);
  assert.deepEqual(notes.map((n) => [n.runId, n.state]), [['empty', 'nothing_to_do'], ['dry', 'excluded']]);

  const later = planWork({ runs, status, now: new Date('2026-11-08T03:11:00Z'), busy: null, excludedShotFolders: [] });
  assert.ok(later.work.some((f) => f.runIds.includes('backing-off')), 'a run is tried again once its backoff has passed');

  const busy = planWork({ runs, status, now: NOW, busy: { pid: 1, runId: 'next' }, excludedShotFolders: [] });
  assert.deepEqual(busy.work, [], 'nothing runs while the collector holds its lock');
  assert.deepEqual(busy.waiting.sort(), ['a', 'b', 'dry'].sort());
});

test('capture names: the collector date folder, or the parent of an "out" folder', () => {
  assert.equal(captureNameOf('/x/captures/2026-11-08'), '2026-11-08');
  assert.equal(captureNameOf('/x/acceptance/launchd-def3a15170ee/out'), 'launchd-def3a15170ee');
});

test('outcomes: lock held is not an attempt, failed blurs finish, other failures back off then give up', () => {
  const okReport = { ingest: [{ errors: [] }], blur: { failed: 1, stillPending: 0 }, publish: {} };
  assert.equal(classifyOutcome({ exitCode: 0, report: okReport }).result, 'done');
  assert.equal(classifyOutcome({ exitCode: 4, report: null }).result, 'later');
  assert.equal(classifyOutcome({ exitCode: 1, report: okReport }).result, 'done_with_problems');
  assert.equal(classifyOutcome({ exitCode: 1, report: { ...okReport, blur: { failed: 0, stillPending: 2 } } }).result, 'retry');
  assert.equal(classifyOutcome({ exitCode: 1, report: null }).result, 'retry');

  const status = { runs: {} };
  recordOutcome(status, ['r'], { result: 'later', reason: 'lock' }, { now: NOW, out: '/o', name: 'o' });
  assert.equal(status.runs.r.attempts, 0);
  const delays = [];
  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    recordOutcome(status, ['r'], { result: 'retry', reason: 'exit 1' }, { now: NOW, out: '/o', name: 'o' });
    if (status.runs.r.nextTryAt) delays.push((new Date(status.runs.r.nextTryAt) - NOW) / 60_000);
  }
  assert.deepEqual(delays, [10, 20, 40, 60, 60, 60, 60]);
  assert.equal(status.runs.r.state, 'gave_up');
});

test('the cleanup is summarized with bytes freed, and files it could not delete finish the run with a problem', () => {
  const cleanup = { dryRun: false, raw: { files: 3 }, shots: { files: 5 }, bytesFreed: 4096, errors: [] };
  assert.deepEqual(summarize({ cleanup }).cleanup, { dryRun: false, rawFiles: 3, shotFiles: 5, bytesFreed: 4096, errors: 0 });
  assert.equal(summarize({ cleanup: { error: 'boom' } }).cleanup, null);
  const report = { ingest: [{ errors: [] }], blur: { failed: 0, stillPending: 0 }, publish: {}, cleanup: { ...cleanup, errors: [{ file: 'f', error: 'e' }] } };
  assert.deepEqual(classifyOutcome({ exitCode: 1, report }), { result: 'done_with_problems', reason: 'cleanup: 1 files not deleted' });
});

let store;
let scratch;
let env;

const tick = (extraEnv = {}, args = []) => promisify(execFile)('node', ['scripts/after-collector.mjs', ...args], { cwd: REPO, env: { ...env, ...extraEnv }, timeout: 300_000 })
  .then(({ stdout }) => ({ code: 0, stdout }))
  .catch((error) => ({ code: error.code, stdout: error.stdout, stderr: error.stderr }));
const readStatus = () => JSON.parse(fs.readFileSync(path.join(scratch, 'own-state/after-collector.json'), 'utf8'));
const versionCount = async () => (await store.db.query('SELECT count(*)::int AS n FROM screen_version')).rows[0].n;
const libraryText = () => fs.readFileSync(path.join(scratch, 'store/library.json'), 'utf8');

// Default capture folder: a copy of the fixture without its deliberately unreadable shot.
let CLEAN;
function writeRun(runId, extra = {}, out = CLEAN) {
  fs.mkdirSync(path.join(scratch, 'collector-state/runs'), { recursive: true });
  fs.writeFileSync(path.join(scratch, 'collector-state/runs', `${runId}.json`), JSON.stringify(runRecord(runId, out, extra)));
}

before(async () => {
  store = await freshTestStore();
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-after-collector-'));
  fs.mkdirSync(path.join(scratch, 'store'));
  fs.mkdirSync(path.join(scratch, 'known-shots'));
  CLEAN = path.join(scratch, 'captures/2026-11-08');
  fs.cpSync(FIXTURE, CLEAN, { recursive: true });
  fs.rmSync(path.join(CLEAN, 'shots/broken.fixture.test__home__desktop.jpg'));
  fs.writeFileSync(path.join(scratch, 'store/library.json'), JSON.stringify({ sample: true, sampleNote: 'base', products: [], flavors: [], screens: [] }));
  fs.writeFileSync(path.join(scratch, 'blocklist.txt'), 'takedown.fixture.test\n');
  fs.writeFileSync(path.join(scratch, 'quarantine.txt'), 'quarantined.fixture.test\n');
  fs.writeFileSync(path.join(scratch, 'collector-quarantine.txt'), 'good.fixture.test\n');
  env = {
    ...process.env,
    DATABASE_URL: store.databaseUrl,
    STORAGE_DIR: store.storageDir,
    PUBLISHED_STORE: path.join(scratch, 'store'),
    BLOCKLIST: path.join(scratch, 'blocklist.txt'),
    QUARANTINE: path.join(scratch, 'quarantine.txt'),
    KNOWN_SHOTS: path.join(scratch, 'known-shots'),
    COLLECTOR_STATE_DIR: path.join(scratch, 'collector-state'),
    DATA_SERVICE_STATE_DIR: path.join(scratch, 'own-state'),
  };
  for (const name of ['B2_BUCKET', 'B2_ENDPOINT', 'B2_REGION', 'B2_KEY_ID', 'B2_APPLICATION_KEY', 'B2_PREFIX', 'DATA_SERVICE_ENV_FILE']) delete env[name];
});

after(async () => {
  await store?.close();
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
});

test('while the collector holds its lock, a finished run waits and nothing is written', async () => {
  writeRun('r1');
  const lock = path.join(scratch, 'collector-state/capture-batch.lock');
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, runId: 'r2' }));
  const libraryBefore = libraryText();
  const result = await tick();
  fs.rmSync(lock);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(await versionCount(), 0);
  assert.equal(libraryText(), libraryBefore);
  assert.equal(readStatus().lastTick.waiting, 1);
  assert.equal(readStatus().lastTick.collectorStateFound, true);
  assert.equal(readStatus().runs.r1, undefined);
});

test('an unreachable database is a counted attempt with backoff; an early tick does not retry it', async () => {
  const broken = { DATABASE_URL: store.databaseUrl.replace(/:\d+\//, ':1/') };
  assert.equal((await tick(broken)).code, 0);
  const first = readStatus().runs.r1;
  assert.equal(first.state, 'retrying');
  assert.equal(first.attempts, 1);
  assert.ok(new Date(first.nextTryAt) > new Date());
  await tick(broken);
  assert.equal(readStatus().runs.r1.attempts, 1, 'not tried again before nextTryAt');
  assert.equal((await tick([], ['--retry', 'r1'])).code, 0);
  assert.equal(readStatus().runs.r1.nextTryAt, null);
});

test('the collector run\'s own quarantine list is honored: its host is not ingested', async () => {
  writeRun('r1', { config: { out: CLEAN, blocklists: [], quarantine: path.join(scratch, 'collector-quarantine.txt') } });
  const result = await tick();
  assert.equal(result.code, 0, result.stderr);
  const entry = readStatus().runs.r1;
  assert.equal(entry.state, 'done', JSON.stringify(entry));
  assert.equal(entry.summary.newVersions, 0, 'good.fixture.test is quarantined by the collector run, so nothing is new');
  assert.equal(await versionCount(), 0);
});

test('a finished run is ingested, blurred and published once, with no hand-run', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) and PUBLISHER_DIR to run the real blur' }, async () => {
  writeRun('r3');
  const result = await tick();
  assert.equal(result.code, 0, result.stderr);
  const entry = readStatus().runs.r3;
  assert.equal(entry.state, 'done', JSON.stringify(entry));
  assert.ok(entry.summary.newVersions > 0);
  assert.equal(entry.summary.blur.stillPending, 0);
  const library = JSON.parse(libraryText());
  const published = library.screens.filter((screen) => screen.publishedBy === 'data-service');
  assert.ok(published.length > 0);
  assert.ok(published.every((screen) => screen.productId === 'good.fixture.test'));
  const versionsAfter = await versionCount();
  const libraryAfter = libraryText();
  await tick();
  assert.equal(await versionCount(), versionsAfter, 'a done run is not run again');
  assert.equal(libraryText(), libraryAfter);
});

test('an unreadable shot keeps the run retrying, while its good shots are already published', { skip: !canBlur && 'needs the real blur (PUBLISHER_PYTHON)' }, async () => {
  const withBroken = path.join(scratch, 'captures/2026-11-09');
  fs.cpSync(FIXTURE, withBroken, { recursive: true });
  writeRun('r4', {}, withBroken);
  assert.equal((await tick()).code, 0);
  const entry = readStatus().runs.r4;
  assert.equal(entry.state, 'retrying', JSON.stringify(entry));
  assert.equal(entry.attempts, 1);
  assert.match(entry.lastError, /1 ingest errors/);
  assert.equal(entry.summary.blur.stillPending, 0);
  assert.ok(entry.summary.publish.fromDataService > 0);
});
