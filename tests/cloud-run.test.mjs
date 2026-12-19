// The scheduled run on GitHub Actions. Intent: the approved plan for it (ADR 0011): never overwrite another
// writer, never shrink the library, stop before costing money, raise an alert after 48 quiet hours, and never
// quarantine for good a site that only refused the runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadState, lossProblem, movePointer, pruneSets, readPointer, saveSet, manifestOf, setIdOf, KEPT_SETS } from '../src/cloud-state.mjs';
import { ALERT_MARKER, TRIAL_ALERT_MARKER, alertDue, collectorEnv, minutesOfRuns, seedRefreshDue, skipReason, MONTHLY_MINUTE_LIMIT } from '../src/cloud-gates.mjs';
import { uploadPublishedStore, FREE_TIER_LIMIT_BYTES } from '../src/published-store-upload.mjs';
import { md5Of } from '../src/storage.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Stands in for one B2 prefix. An object's etag is the md5 of its bytes, as B2 answers for a single upload.
function bucket() {
  const objects = new Map();
  const writes = [];
  return {
    objects,
    writes,
    async put(key, bytes) { writes.push(key); objects.set(key, Buffer.from(bytes)); },
    async get(key) { return objects.get(key); },
    async getObject(key) { return objects.has(key) ? { bytes: objects.get(key), etag: md5Of(objects.get(key)) } : null; },
    async head(key) { return objects.has(key) ? { etag: md5Of(objects.get(key)) } : null; },
    async remove(key) { objects.delete(key); },
    async list() { return [...objects].map(([key, bytes]) => ({ key, size: bytes.length, md5: md5Of(bytes) })); },
    async bucketBytes() { return [...objects.values()].reduce((sum, bytes) => sum + bytes.length, 0); },
  };
}

const setAt = (day, library) => manifestOf({
  id: setIdOf(new Date(Date.UTC(2026, 0, day)), 'test'), libraryMd5: md5Of(Buffer.from(library)),
  publishedAt: `2026-01-${String(day).padStart(2, '0')}T00:00:00.000Z`, seedRefreshedAt: null, library: null,
});

async function saved(state, published, day, library) {
  const manifest = setAt(day, library);
  await saveSet(state, manifest, { files: Buffer.from('files') });
  await published.put('library.json', Buffer.from(library));
  await movePointer(state, manifest);
  return manifest;
}

test('a run starts from the state that goes with the live library, also after one that stopped before the pointer', async () => {
  const state = bucket();
  const published = bucket();
  assert.equal(await loadState({ state, published }), null);
  const first = await saved(state, published, 1, 'library one');
  assert.equal((await loadState({ state, published })).pointer.set, first.id);

  const second = setAt(2, 'library two');
  await saveSet(state, second, { files: Buffer.from('files') });
  assert.equal((await loadState({ state, published })).pointer.set, first.id, 'the library upload never happened');
  await published.put('library.json', Buffer.from('library two'));
  const loaded = await loadState({ state, published });
  assert.equal(loaded.pointer.set, second.id);
  assert.equal((await readPointer(state)).set, second.id);
});

test('a library written without saving state stops the run before anything is written', async () => {
  const state = bucket();
  const published = bucket();
  await saved(state, published, 1, 'library one');
  await published.put('library.json', Buffer.from('written by another machine'));
  state.writes.length = 0;
  await assert.rejects(loadState({ state, published }), /nothing was written/);
  assert.deepEqual(state.writes, []);
});

test('the newest 14 state sets are kept', async () => {
  const state = bucket();
  const published = bucket();
  const ids = [];
  for (let day = 1; day <= 17; day++) ids.push((await saved(state, published, day, `library ${day}`)).id);
  await pruneSets(state);
  const left = [...new Set([...state.objects.keys()].filter((key) => key.startsWith('sets/')).map((key) => key.split('/')[1]))].sort();
  assert.equal(KEPT_SETS, 14);
  assert.deepEqual(left, ids.slice(3));
});

test('a library that loses more than 2 percent beyond the blocklist is refused', () => {
  const library = (domains) => ({
    products: domains.map((domain) => ({ id: domain, domain })),
    screens: domains.map((domain) => ({ id: `${domain}__home`, productId: domain })),
  });
  const domains = Array.from({ length: 100 }, (_, n) => `site${n}.test`);
  const live = library(domains);
  assert.equal(lossProblem(live, library(domains.slice(2)), new Set()), null);
  assert.match(lossProblem(live, library(domains.slice(3)), new Set()), /3 of 100 products/);
  assert.equal(lossProblem(live, library(domains.slice(10)), new Set(domains.slice(0, 10))), null);
  const fewerScreens = { products: live.products, screens: live.screens.slice(3) };
  assert.match(lossProblem(live, fewerScreens, new Set()), /3 of 100 screens/);
});

test('the library is written only after the state that goes with it, and not at all when saving that fails', async () => {
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-store-'));
  fs.mkdirSync(path.join(storeDir, 'images/full'), { recursive: true });
  fs.writeFileSync(path.join(storeDir, 'images/full/a.jpg'), 'image');
  fs.writeFileSync(path.join(storeDir, 'library.json'), 'new library');
  const published = bucket();
  await published.put('library.json', Buffer.from('old library'));
  published.writes.length = 0;

  await assert.rejects(uploadPublishedStore({ storage: published, storeDir, beforeLibrary: async () => { throw new Error('state not saved'); } }), /state not saved/);
  assert.equal(published.objects.get('library.json').toString(), 'old library');

  published.writes.length = 0;
  await uploadPublishedStore({ storage: published, storeDir, beforeLibrary: async () => published.writes.push('(state saved)') });
  assert.deepEqual(published.writes, ['(state saved)', 'library.json']);
  fs.rmSync(storeDir, { recursive: true, force: true });
});

test('a run is skipped after a publish within 18 hours and at the cost limits, which a person cannot force past', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  const pointer = { publishedAt: '2026-01-09T19:00:00Z' };
  const ask = (changes) => skipReason({ pointer, minutes: 0, bucketBytes: 0, now, ...changes });
  assert.match(ask({}), /17\.0 hours ago/);
  assert.equal(ask({ force: true }), null);
  assert.equal(ask({ pointer: { publishedAt: '2026-01-09T17:00:00Z' } }), null);
  assert.equal(MONTHLY_MINUTE_LIMIT, 1600);
  assert.match(ask({ force: true, minutes: 1600 }), /1600 workflow minutes/);
  assert.match(ask({ force: true, bucketBytes: FREE_TIER_LIMIT_BYTES }), /bucket holds/);
  assert.match(ask({ pointer: null, force: true }), /handed over/);
});

test('each finished run counts its minutes rounded up', () => {
  const run = (id, from, to, status = 'completed') => ({ id, status, run_started_at: `2026-01-01T${from}Z`, updated_at: `2026-01-01T${to}Z` });
  const runs = [run(1, '00:00:00', '00:30:01'), run(2, '01:00:00', '01:00:20'), run(3, '02:00:00', '02:10:00', 'in_progress')];
  assert.equal(minutesOfRuns(runs), 32);
  assert.equal(minutesOfRuns(runs, { currentRunId: 2 }), 31);
});

test('new sites are searched once per week, from Monday in Bangkok', () => {
  // 2026-01-05 is a Monday; 17:00 UTC on Sunday the 4th is Monday 00:00 in Bangkok.
  const monday = new Date('2026-01-04T23:00:00Z');
  assert.equal(seedRefreshDue('2026-01-04T16:59:00Z', monday), true);
  assert.equal(seedRefreshDue('2026-01-04T17:30:00Z', monday), false);
  assert.equal(seedRefreshDue('2026-01-04T17:30:00Z', new Date('2026-01-10T12:00:00Z')), false);
  assert.equal(seedRefreshDue(null, monday), true);
});

test('the alert is raised after 48 quiet hours, once a day', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  const publishedAt = '2026-01-08T11:00:00Z';
  assert.equal(alertDue({ publishedAt: '2026-01-08T13:00:00Z', comments: [], now }), false);
  assert.equal(alertDue({ publishedAt, comments: [], now }), true);
  assert.equal(alertDue({ publishedAt, comments: [{ body: `${ALERT_MARKER}\nquiet`, created_at: '2026-01-10T01:00:00Z' }], now }), false);
  assert.equal(alertDue({ publishedAt, comments: [{ body: `${TRIAL_ALERT_MARKER}\ntrial`, created_at: '2026-01-10T01:00:00Z' }], now }), true);
  assert.equal(alertDue({ publishedAt, comments: [{ body: 'an ordinary comment', created_at: '2026-01-10T01:00:00Z' }], now }), true);
});

test('a site that refuses the runner goes on the Thai-connection list, not into quarantine', async (t) => {
  const server = http.createServer((req, res) => {
    res.writeHead(req.url === '/robots.txt' ? 404 : 403);
    res.end('<title>Forbidden</title>');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-collect-'));
  t.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(work, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(work, 'seed'));
  fs.writeFileSync(path.join(work, 'seed/queue.jsonl'), `http://127.0.0.1:${server.address().port}/\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(work, 'seed/queue.jsonl'), past, past); // the collector waits out a queue still being written
  const settings = collectorEnv({ repo: REPO, work, out: path.join(work, 'captures'), mode: 'new', limit: 1, watchdogMin: 5 });

  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], { env: { ...process.env, ...settings, MIN_FREE_GB: '0' } })
    .catch((error) => { if (error.code !== 1) throw error; });

  assert.match(fs.readFileSync(path.join(work, 'state/needs-thai-connection.txt'), 'utf8'), /^127\.0\.0\.1 # .*denied/m);
  assert.equal(fs.existsSync(path.join(work, 'state/quarantine.txt')), false);
});
