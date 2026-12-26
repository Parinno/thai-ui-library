// The scheduled run on GitHub Actions. Intent: the approved plan for it (ADR 0011): never overwrite another
// writer, never shrink the library, stop before costing money, raise an alert after 48 quiet hours, and never
// quarantine for good a site that only refused the runner.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { clearTrialLeftovers, commitRun, loadState, lossProblem, movePointer, pruneSets, readPointer, saveSet, manifestOf, setIdOf, KEPT_SETS } from '../src/cloud-state.mjs';
import { ALERT_MARKER, STORAGE_WARN_BYTES, STORAGE_WARN_MARKER, TRIAL_ALERT_MARKER, alertDue, backfillMinutes, collectorEnv, describeCollectorRun, forgetFailedHosts, forgetFailedHostsAsBefore, unrecordedShots, minutesOfJobs, FREE_TIER_LIMIT_BYTES, TRIAL_LIMIT_BYTES, CAPTURE_MINUTES, hasTrialHeadroom, seedRefreshDue, skipReason, storageWarningDue, MONTHLY_MINUTE_LIMIT, WATCHDOG_GRACE_MINUTES, minutesSpentToday, bangkokDay } from '../src/cloud-gates.mjs';
import { countDownloads, describeDownloads } from '../src/download-tally.mjs';
import { createB2Storage, md5Of } from '../src/storage.mjs';
import { setWriter, writerOf, MACHINE, MACHINE_LOCK, SWITCHING, WORKFLOW } from '../src/writer.mjs';
import { freshTestStore } from './support/test-store.mjs';
import './support/fast-collector.mjs';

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
  await setWriter(published, WORKFLOW);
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
  state.writes.length = 0;
  await setWriter(published, MACHINE);
  await assert.rejects(loadState({ state, published }), /writer is machine/);
  assert.deepEqual(state.writes, []);
  await setWriter(published, WORKFLOW);
  assert.equal((await loadState({ state, published, repair: false })).pointer.set, second.id);
  assert.deepEqual(state.writes, []);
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

test('the newest 14 finished state sets are kept, and unfinished ones take none of their places', async () => {
  const state = bucket();
  const published = bucket();
  const ids = [];
  for (let day = 1; day <= 17; day++) ids.push((await saved(state, published, day, `library ${day}`)).id);
  // two runs that saved a set and stopped before their pointer, then one that finished
  for (const hour of [1, 2]) {
    await saveSet(state, { ...setAt(17, 'never published'), id: setIdOf(new Date(Date.UTC(2026, 0, 17, hour)), 'stopped') }, { files: Buffer.from('files') });
  }
  ids.push((await saved(state, published, 18, 'library 18')).id);
  await pruneSets(state);
  const left = [...new Set([...state.objects.keys()].filter((key) => key.startsWith('sets/')).map((key) => key.split('/')[1]))].sort();
  assert.equal(KEPT_SETS, 14);
  assert.deepEqual(left, ids.slice(4));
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
  // two Versions of a page that looked the same share one image
  const versioned = (ids) => ({ products: [], screens: [{ id: 's', productId: 'site0.test', versions: ids.map((id) => ({ id, imageKeyFull: 'same' })) }] });
  assert.match(lossProblem(versioned(['old', 'new']), versioned(['new']), new Set(), 0), /1 of 2 versions/);
});

// One log across both prefixes, so the order between them shows.
function run({ day = 2, library = 'new library' } = {}) {
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-store-'));
  fs.mkdirSync(path.join(storeDir, 'images/full'), { recursive: true });
  fs.writeFileSync(path.join(storeDir, 'images/full/a.jpg'), 'image');
  fs.writeFileSync(path.join(storeDir, 'library.json'), library);
  const state = bucket();
  const published = bucket();
  const log = [];
  for (const [name, store] of [['state', state], ['published', published]]) {
    const put = store.put;
    store.put = async (key, bytes) => { log.push(`${name}/${key}`); await put(key, bytes); };
  }
  const manifest = setAt(day, library);
  const commit = (changes) => commitRun({
    state, published, libraryMd5: md5Of(Buffer.from('old library')), manifest, files: Buffer.from('files'), storeDir, ...changes,
  });
  return { state, published, log, manifest, commit, storeDir };
}

async function started(options) {
  const it = run(options);
  await saved(it.state, it.published, 1, 'old library');
  it.log.length = 0;
  return it;
}

test('images go up first, then the state set, then the library, then the pointer', async (t) => {
  const { log, manifest, commit, storeDir } = await started();
  t.after(() => fs.rmSync(storeDir, { recursive: true, force: true }));
  await commit();
  assert.deepEqual(log, ['published/images/full/a.jpg', `state/sets/${manifest.id}/files.tar.gz`, `state/sets/${manifest.id}/manifest.json`,
    'published/library.json', 'state/pointer.json']);
});

test('nothing more is written once someone else publishes during a run, with a library or without', async (t) => {
  for (const [when, expected] of [['before', []], ['images', ['published/images/full/a.jpg']], ['state', ['published/images/full/a.jpg', 'sets']]]) {
    const it = await started();
    t.after(() => fs.rmSync(it.storeDir, { recursive: true, force: true }));
    const other = () => it.published.objects.set('library.json', Buffer.from('written by another machine'));
    if (when === 'before') other();
    const [store, match] = when === 'images' ? [it.published, 'images/'] : [it.state, 'manifest.json'];
    const put = store.put;
    store.put = async (key, bytes) => { await put(key, bytes); if (when !== 'before' && key.includes(match)) other(); };
    await assert.rejects(it.commit(), /library\.json changed/);
    assert.equal(it.published.objects.get('library.json').toString(), 'written by another machine');
    assert.deepEqual([...new Set(it.log.map((key) => (key.startsWith('state/sets/') ? 'sets' : key)))], expected, when);
  }
  const quiet = await started();
  t.after(() => fs.rmSync(quiet.storeDir, { recursive: true, force: true }));
  quiet.published.objects.set('library.json', Buffer.from('written by another machine'));
  await assert.rejects(quiet.commit({ storeDir: null }), /library\.json changed/);
  assert.deepEqual(quiet.log, []);
});

test('a switch of writer during a run stops it before the library and before the pointer, with a library or without', async (t) => {
  // [when the other side takes over, changes to the run, what was written]
  for (const [when, changes, expected] of [
    ['before', {}, []],
    ['manifest.json', {}, ['published/images/full/a.jpg', 'sets']],
    ['manifest.json', { storeDir: null }, ['sets']],
    ['library.json', {}, ['published/images/full/a.jpg', 'sets', 'published/library.json']],
  ]) {
    for (const other of [MACHINE, SWITCHING]) {
      const it = await started();
      t.after(() => fs.rmSync(it.storeDir, { recursive: true, force: true }));
      const takeOver = () => it.published.objects.set('writer.json', Buffer.from(JSON.stringify({ writer: other })));
      if (when === 'before') takeOver();
      for (const store of [it.state, it.published]) {
        const put = store.put;
        store.put = async (key, bytes) => { await put(key, bytes); if (key.endsWith(when)) takeOver(); };
      }
      await assert.rejects(it.commit(changes), new RegExp(`writer is ${other}`));
      assert.deepEqual([...new Set(it.log.map((key) => (key.startsWith('state/sets/') ? 'sets' : key)))], expected, `${when} ${other}`);
    }
  }
});

test('a prefix nobody has claimed belongs to the machine', async () => {
  assert.equal(await writerOf(bucket()), MACHINE);
});

test('the state set counts toward the storage limit, with a library or without', async (t) => {
  for (const changes of [{}, { storeDir: null }]) {
    const it = await started();
    t.after(() => fs.rmSync(it.storeDir, { recursive: true, force: true }));
    const held = await it.published.bucketBytes();
    // room for the image and the library, none for the state
    const limitBytes = held + Buffer.byteLength('imagenew library') + 20;
    it.state.bucketBytes = it.published.bucketBytes = async () => held;
    await assert.rejects(it.commit({ ...changes, limitBytes }), /refusing to (upload|save state)/);
    assert.deepEqual(it.log, []);
  }
});

test('the bucket size counts every stored version on every page', async (t) => {
  const page = (sizes, more) => `<ListVersionsResult>${sizes.map((size) => `<Version><Key>k</Key><Size>${size}</Size></Version>`).join('')}`
    + `<IsTruncated>${Boolean(more)}</IsTruncated>${more ? '<NextKeyMarker>k</NextKeyMarker><NextVersionIdMarker>v</NextVersionIdMarker>' : ''}</ListVersionsResult>`;
  const server = http.createServer((req, res) => {
    const query = new URL(req.url, 'http://bucket').searchParams;
    res.writeHead(200, { 'Content-Type': 'application/xml' });
    if (!query.has('versions')) return res.end('<ListBucketResult><Contents><Key>k</Key><Size>5</Size><ETag>e</ETag></Contents></ListBucketResult>');
    res.end(query.get('key-marker') === 'k' ? page([300]) : page([5, 70], true));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const storage = createB2Storage({ bucket: 'b', endpoint: `http://127.0.0.1:${server.address().port}`, region: 'r', keyId: 'id', applicationKey: 'key' });
  assert.equal(await storage.bucketBytes(), 375);
});

test('a shot that could not be recorded leaves only its own page to be taken again', () => {
  const before = { 'old.test': { kinds: { home: 'h' }, addresses: { desktop: ['h'], mobile: ['h'] }, complete: true, closedBy: 'free-allowance' } };
  const after = {
    'old.test': { kinds: { home: 'h', fund: 'f', shop: 's' }, layouts: { home: 'a', fund: 'b', shop: 'c' }, addresses: { desktop: ['h', 'f', 's'], mobile: ['h', 'f', 's'] }, complete: true, closedBy: 'free-allowance' },
    'new.test': { kinds: { home: 'h' } },
    'fine.test': { kinds: { home: 'h' } },
  };
  const taken = new Map([['old.test__fund__desktop.jpg', 'f'], ['old.test__fund__mobile.jpg', 'f'], ['new.test__home__desktop.jpg', 'h']]);
  const next = forgetFailedHosts(after, before, ['old.test__fund__desktop.jpg', 'old.test__fund__mobile.jpg', 'new.test__home__desktop.jpg'], taken);
  assert.deepEqual(next['old.test'], { kinds: { home: 'h', shop: 's' }, layouts: { home: 'a', shop: 'c' }, addresses: { desktop: ['h', 's'], mobile: ['h', 's'] }, complete: false });
  assert.equal('new.test' in next, false);
  assert.deepEqual(next['fine.test'], after['fine.test']);
});

// Intent: the free +10 counts pages the library lists, and a page one of whose sizes was recorded is listed (THUL-16 review).
test('a page that lost one of its two shots stays, and one that lost every shot goes, with the address each ended on', () => {
  const entry = { kinds: { home: 'h', fund: 'f', shop: 's' }, addresses: { desktop: ['h', 'f', 's2'], mobile: ['h', 'f', 's2'] }, complete: true, closedBy: 'free-allowance' };
  const taken = new Map(['home__desktop', 'home__mobile', 'fund__desktop', 'fund__mobile', 'shop__desktop', 'shop__mobile'].map((name) => {
    const [kind] = name.split('__');
    return [`a.test__${name}.jpg`, kind === 'shop' ? 's2' : kind[0] === 'h' ? 'h' : 'f'];
  }));
  const next = forgetFailedHosts({ 'a.test': entry }, {}, ['a.test__fund__mobile.jpg', 'a.test__shop__desktop.jpg', 'a.test__shop__mobile.jpg'], taken);
  assert.deepEqual(Object.keys(next['a.test'].kinds), ['home', 'fund']);
  assert.deepEqual(next['a.test'].addresses, { desktop: ['h', 'f'], mobile: ['h', 'f'] }, 'the redirect destination went too');
  assert.equal(next['a.test'].complete, false);
});

// Intent: no page already held is taken again, and a lost page frees only what this run added (THUL-16 review).
test('a lost page keeps the address the library already held for the other size', () => {
  const before = { 'a.test': { kinds: { home: 'h' }, addresses: { desktop: ['h', 'held'], mobile: ['h'] }, complete: false } };
  const entry = { kinds: { home: 'h', promo: 'held-or-new' }, addresses: { desktop: ['h', 'held'], mobile: ['h', 'held'] }, complete: true, closedBy: 'free-allowance' };
  // the new page's mobile shot ended on an address held at desktop size only; neither of its shots was recorded
  const taken = new Map([['a.test__promo__desktop.jpg', 'new-desktop'], ['a.test__promo__mobile.jpg', 'held']]);
  const next = forgetFailedHosts({ 'a.test': { ...entry, addresses: { desktop: ['h', 'held', 'new-desktop'], mobile: ['h', 'held'] } } }, before, ['a.test__promo__desktop.jpg', 'a.test__promo__mobile.jpg'], taken);
  assert.deepEqual(next['a.test'], before['a.test'], 'the visit leaves the ledger as it was, held addresses included');
  const partial = forgetFailedHosts({ 'a.test': { kinds: { home: 'h', fund: 'f', promo: 'p' }, addresses: { desktop: ['h', 'held', 'f', 'p'], mobile: ['h', 'f', 'held'] }, complete: true } },
    { 'a.test': { kinds: { home: 'h', fund: 'f' }, addresses: { desktop: ['h', 'held', 'f'], mobile: ['h', 'f'] } } }, ['a.test__promo__desktop.jpg', 'a.test__promo__mobile.jpg'],
    new Map([['a.test__promo__desktop.jpg', 'p'], ['a.test__promo__mobile.jpg', 'held']]));
  assert.deepEqual(partial['a.test'].addresses, { desktop: ['h', 'held', 'f'], mobile: ['h', 'f'] }, 'held stays at desktop size, the mobile copy this run added goes');
});

// Intent: the free +10 counts what the library took (THUL-16 review), read from ingest's own report at the edge of the allowance.
test('what ingest left out decides which pages the free 10 gives back', () => {
  const ingest = [{ errors: [{ file: 'a.test__fund__mobile.jpg' }], skipped: [
    { file: 'a.test__fund__desktop.jpg', reason: 'shot file missing' },
    { file: 'a.test__shop__desktop.jpg', reason: 'same bytes as an already published shot' },
    { file: 'a.test__blog__desktop.jpg', reason: 'page blocked' },
  ] }];
  assert.deepEqual(unrecordedShots(ingest, false), ['a.test__fund__mobile.jpg'], 'off: only a shot ingest failed on, as before');
  const lost = unrecordedShots(ingest, true);
  assert.deepEqual(lost, ['a.test__fund__mobile.jpg', 'a.test__fund__desktop.jpg', 'a.test__shop__desktop.jpg']);
  const taken = new Map([['a.test__fund__desktop.jpg', 'f'], ['a.test__fund__mobile.jpg', 'f'], ['a.test__shop__desktop.jpg', 's'], ['a.test__shop__mobile.jpg', 's'], ['a.test__blog__desktop.jpg', 'b']]);
  const before = { 'a.test': { kinds: { home: 'h' }, addresses: { desktop: ['h'], mobile: ['h'] }, complete: false } };
  const after = { 'a.test': { kinds: { home: 'h', fund: 'f', shop: 's', blog: 'b' }, addresses: { desktop: ['h', 'f', 's', 'b'], mobile: ['h', 'f', 's'] }, complete: true, closedBy: 'free-allowance' } };
  const next = forgetFailedHosts(after, before, lost, taken)['a.test'];
  // fund lost both sizes (error and missing file): given back. shop's desktop was not taken but its mobile was: it stays. blog was never lost.
  assert.deepEqual(Object.keys(next.kinds), ['home', 'shop', 'blog']);
  assert.deepEqual(next.addresses, { desktop: ['h', 's', 'b'], mobile: ['h', 's'] });
  assert.equal(next.complete, false, 'a site that gave a page back is open for the next round');
});

test('with deepening off a lost shot puts the host back as before', () => {
  const before = { 'old.test': { kinds: { home: 'h' }, complete: true } };
  const after = { 'old.test': { kinds: { home: 'h', fund: 'f' } }, 'new.test': { kinds: { home: 'h' } }, 'fine.test': { kinds: { home: 'h' } } };
  const next = forgetFailedHostsAsBefore(after, before, ['old.test__fund__mobile.jpg', 'new.test__home__desktop.jpg']);
  assert.deepEqual(next, { 'old.test': before['old.test'], 'fine.test': { kinds: { home: 'h' } } });
});

test('a site that lost no page keeps its closed state', () => {
  const entry = { kinds: { home: 'h', fund: 'f' }, complete: true, closedBy: 'free-allowance' };
  const taken = new Map([['a.test__fund__desktop.jpg', 'f'], ['a.test__fund__mobile.jpg', 'f']]);
  assert.deepEqual(forgetFailedHosts({ 'a.test': entry }, {}, ['a.test__fund__mobile.jpg'], taken), { 'a.test': entry });
});

test('only a trial with no library is emptied of what an unfinished run left', async () => {
  const published = bucket();
  await published.put('images/full/a.jpg', Buffer.from('image'));
  assert.equal(await clearTrialLeftovers(published, { root: '', libraryMd5: null }), 0);
  assert.equal(await clearTrialLeftovers(published, { root: 'trial/', libraryMd5: 'abc' }), 0);
  assert.equal(published.objects.size, 1);
  assert.equal(await clearTrialLeftovers(published, { root: 'trial/', libraryMd5: null }), 1);
  assert.equal(published.objects.size, 0);
});

// Runs a command of scripts/cloud-run.mjs from `repo` against a stand-in GitHub, with settings that reach no bucket.
async function command(t, name, { repo = REPO, answer, env = {}, args = [], node = [] }) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => { requests.push({ method: req.method, url: req.url, body }); req.body = body; answer(req, res); });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const result = await promisify(execFile)(process.execPath, [...node, path.join(repo, 'scripts/cloud-run.mjs'), name, ...args], {
    env: {
      PATH: process.env.PATH, GITHUB_API_URL: url, GITHUB_REPOSITORY: 'owner/repo', GITHUB_REF: 'refs/heads/main',
      B2_BUCKET: 'b', B2_ENDPOINT: url, B2_REGION: 'r', B2_KEY_ID: 'id', B2_APPLICATION_KEY: 'key', SITE_EDITIONS: '/dev/null', ...env,
    },
  }).then(({ stdout }) => ({ failed: false, stdout, stderr: '' }), (error) => ({ failed: true, stdout: error.stdout, stderr: error.stderr }));
  return { ...result, requests };
}

test('a run that cannot read the repository, or count the minutes of a private one, does not go ahead', async (t) => {
  const output = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-gate-')), 'output');
  t.after(() => fs.rmSync(path.dirname(output), { recursive: true, force: true }));
  const unread = await command(t, 'gate', { env: { GITHUB_OUTPUT: output }, answer: (req, res) => { res.writeHead(502); res.end(); } });
  assert.equal(unread.failed, true);
  assert.match(unread.stderr, /GitHub answered 502 to the repository read/);
  const uncounted = await command(t, 'gate', {
    env: { GITHUB_OUTPUT: output },
    answer: (req, res) => {
      if (req.url !== '/repos/owner/repo') { res.writeHead(502); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"visibility":"private","private":true}');
    },
  });
  assert.equal(uncounted.failed, true);
  assert.match(uncounted.stderr, /GitHub answered 502 to \/actions\/runs/);
  assert.equal(fs.existsSync(output), false);
});

// Stands in for the bucket: `objects` by key, listed as stored versions beside others of the given `sizes`.
function s3(req, res, { objects = {}, sizes = [] } = {}) {
  const url = new URL(req.url, 'http://bucket');
  if (url.searchParams.has('versions')) {
    const prefix = url.searchParams.get('prefix') ?? '';
    const listed = [...sizes.map((size) => ['k', size]), ...Object.entries(objects).filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key, value.length])];
    res.writeHead(200, { 'Content-Type': 'application/xml' });
    return res.end(`<ListVersionsResult>${listed.map(([key, size]) => `<Version><Key>${key}</Key><VersionId>1</VersionId><Size>${size}</Size></Version>`).join('')}<IsTruncated>false</IsTruncated></ListVersionsResult>`);
  }
  const key = url.pathname.slice('/b/'.length);
  if (req.method === 'DELETE') { delete objects[key]; res.writeHead(204); return res.end(); }
  if (req.method === 'PUT') objects[key] = /\{.*\}/.exec(req.body)?.[0] ?? '';
  else if (!(key in objects)) { res.writeHead(404, { 'Content-Type': 'application/xml' }); return res.end('<Error><Code>NoSuchKey</Code></Error>'); }
  res.writeHead(200, { ETag: '"e"' });
  res.end(req.method === 'GET' ? objects[key] : '');
}

// Stands in for GitHub and the bucket of a trial; `running` is how many capture runs are unfinished.
async function trial(t) {
  const store = await freshTestStore();
  t.after(() => store.close());
  const it = { objects: {}, sizes: [0], running: 0, during: null, store };
  it.answer = async (req, res) => {
    if (!req.url.startsWith('/repos/')) return s3(req, res, it);
    const { during } = it;
    it.during = null;
    await during?.();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ total_count: req.url.includes('status=in_progress') ? it.running : 0, workflow_runs: [] }));
  };
  it.ask = (name, options = {}) => command(t, name, { env: { GITHUB_REF: '', B2_ROOT: 'trial/', DATABASE_URL: store.databaseUrl }, answer: it.answer, ...options });
  return it;
}

// The case a calendar month misses: a run of 31 January re-run on 1 March, across a 28-day February.
test('a re-run of a run created before last month counts against this month', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-gate-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const clock = path.join(dir, 'clock.mjs');
  fs.writeFileSync(clock, `const Real = Date; const shift = Real.parse('2027-03-01T05:00:00Z') - Real.now();
globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + shift])); } static now() { return Real.now() + shift; } };`);
  const first = { id: 7, status: 'completed', run_attempt: 1, created_at: '2027-01-31T01:00:00Z', run_started_at: '2027-01-31T01:00:00Z', updated_at: '2027-01-31T02:00:00Z' };
  const again = { ...first, run_attempt: 2, run_started_at: '2027-03-01T01:00:00Z', updated_at: '2027-03-01T02:30:00Z' };
  const result = await command(t, 'gate', {
    node: ['--import', clock],
    answer: (req, res) => {
      if (!req.url.startsWith('/repos/')) return s3(req, res, { objects: { 'state/pointer.json': '{"publishedAt":"2027-02-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}' } });
      const since = decodeURIComponent(req.url).match(/created=>=([\d-]+)/)?.[1];
      const listed = since && again.created_at.slice(0, 10) >= since ? [again] : [];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const jobs = [first, again].map((run) => ({ run_id: run.id, run_attempt: run.run_attempt, status: run.status, started_at: run.run_started_at, completed_at: run.updated_at }));
      res.end(JSON.stringify(req.url.includes('/jobs') ? { total_count: jobs.length, jobs } : { total_count: listed.length, workflow_runs: listed }));
    },
  });
  assert.match(result.stdout, /running; 90 workflow minutes used/, result.stderr);
});

// Issue #106: stay inside the free 2,000 minutes. CI's come out of the same allowance, and GitHub bills each of its
// three side-by-side jobs.
test('the minutes of every job of every workflow count toward the month\'s limit', async (t) => {
  const now = new Date();
  const after = (minutes) => new Date(now.getTime() + minutes * 60_000).toISOString();
  // one CI run, started this month whatever the day: 600 minutes on the clock, 1,800 billed
  const ci = { id: 7, name: 'CI', status: 'completed', run_attempt: 1, run_started_at: now.toISOString(), updated_at: after(600) };
  const jobs = [1, 2, 3].map((id) => ({ id, run_id: 7, run_attempt: 1, status: 'completed', conclusion: 'success', started_at: now.toISOString(), completed_at: after(600) }));
  const result = await command(t, 'gate', {
    answer: (req, res) => {
      if (!req.url.startsWith('/repos/')) return s3(req, res, { objects: { 'state/pointer.json': '{"publishedAt":"2026-01-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}' } });
      const listed = req.url.includes('/workflows/') ? [] : [ci];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(req.url.includes('/jobs') ? { total_count: jobs.length, jobs } : { total_count: listed.length, workflow_runs: listed }));
    },
  });
  assert.match(result.stdout, /skipped: 1800 workflow minutes used this month/, result.stderr);
});

// Standard runners are free in a public repository, so its minutes neither count nor stop a run. Internal ones are billed.
test('only a repository that is not public has its minutes counted against the month\'s limit', async (t) => {
  const now = new Date();
  const after = (minutes) => new Date(now.getTime() + minutes * 60_000).toISOString();
  const run = { id: 7, name: 'CI', status: 'completed', run_attempt: 1, run_started_at: now.toISOString(), updated_at: after(1800) };
  const jobs = [{ id: 1, run_id: 7, run_attempt: 1, status: 'completed', conclusion: 'success', started_at: now.toISOString(), completed_at: after(1800) }];
  const gate = (visibility) => command(t, 'gate', {
    answer: (req, res) => {
      if (!req.url.startsWith('/repos/')) return s3(req, res, { objects: { 'state/pointer.json': '{"publishedAt":"2026-01-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}' } });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url === '/repos/owner/repo') return res.end(JSON.stringify({ visibility, private: visibility !== 'public' }));
      res.end(JSON.stringify(req.url.includes('/jobs') ? { total_count: jobs.length, jobs } : { total_count: 1, workflow_runs: [run] }));
    },
  });
  const open = await gate('public');
  assert.match(open.stdout, /running; the repository is public, so its workflow minutes are free and not counted/, open.stderr);
  assert.deepEqual(open.requests.filter((request) => request.url.includes('/actions/')), []);
  for (const visibility of ['private', 'internal']) {
    const billed = await gate(visibility);
    assert.match(billed.stdout, /skipped: 1800 workflow minutes used this month/, billed.stderr);
  }
});

// The approved 9 GB ceiling: a trial writes only after a grant found room while no live write was under way.
test('a trial is allowed to write only after the whole bucket is found to have room and no live write is under way', async (t) => {
  const it = await trial(t);
  const gate = async () => (await it.ask('gate')).stdout;
  const refused = async (why) => {
    assert.match((await it.ask('trial-allowance')).stderr, why);
    assert.match(await gate(), /no verified storage headroom/);
  };

  // the machine's data service is uploading
  await it.store.db.query('SELECT pg_advisory_lock(hashtext($1))', [MACHINE_LOCK]);
  await refused(/running on this machine/);
  await it.store.db.query('SELECT pg_advisory_unlock_all()');
  // a workflow run is under way
  it.running = 1;
  await refused(/Capture run is in_progress/);
  it.running = 0;
  it.sizes = [FREE_TIER_LIMIT_BYTES];
  await refused(/no room for a trial/);
  assert.deepEqual(it.objects, {}, 'a refused first grant keeps no room');
  it.sizes = [0];
  // a trial that asks while the grant is still checking, or after it stopped there, is refused
  let meanwhile;
  it.during = async () => { meanwhile = await gate(); };
  assert.equal((await it.ask('trial-allowance')).failed, false);
  assert.match(meanwhile, /no verified storage headroom/);
  assert.match(await gate(), /no state has been handed over/);
});

// The approved 9 GB ceiling: a write already sent may still land, so a refused renewal keeps the room and ends the writing.
test('a refused renewal keeps the room of a write still under way, and the trial writes nothing more', async (t) => {
  const it = await trial(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-trial-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const queue = path.join(dir, 'queue.jsonl');
  fs.writeFileSync(queue, 'https://a.test/\n');
  assert.equal((await it.ask('trial-allowance')).failed, false);
  let renewal;
  const result = await it.ask('handover', {
    args: ['--trial-queue', queue],
    answer: async (req, res) => {
      // the first state file is held until a renewal has been refused
      if (req.method === 'PUT' && req.url.includes('files.tar.gz')) {
        it.sizes = [FREE_TIER_LIMIT_BYTES];
        renewal = await it.ask('trial-allowance');
      }
      return it.answer(req, res);
    },
  });
  assert.match(renewal.stderr, /no room for a trial/);
  assert.ok('trial/state/allowance.json' in it.objects);
  assert.match(result.stderr, /no verified storage headroom/);
  const written = result.requests.filter((request) => request.method === 'PUT').map((request) => request.url.split('?')[0].split('/').at(-1));
  assert.deepEqual(written, ['writer.json', 'files.tar.gz']);
});

// The approved one-writer rule (ADR 0011). B2 has no conditional write, so authority moves only once the old side has
// ended, and the machine gets it back only after its restore is checked.
test('the writer moves only when the old side has ended, and back to the machine only after a checked restore', async (t) => {
  const store = await freshTestStore();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-back-'));
  t.after(async () => { await store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  let writer = WORKFLOW;
  let running = 0;
  const ask = (name, args = [], env = {}) => command(t, name, {
    args,
    env: { GITHUB_REF: '', DATABASE_URL: store.databaseUrl, PUBLISHED_STORE: dir, ...env },
    answer: (req, res) => {
      if (req.url.startsWith('/repos/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        const listed = req.url.includes('/workflows/capture.yml/') && req.url.includes('status=in_progress');
        return res.end(JSON.stringify({ total_count: listed ? running : 0 }));
      }
      return s3(req, res, { objects: {
        'published/writer.json': JSON.stringify({ writer }), 'published/library.json': '{"products":[],"screens":[]}',
        'state/pointer.json': '{"set":"s1","libraryMd5":"e"}', 'state/sets/s1/database.dump': 'dump', 'state/sets/s1/files.tar.gz': 'files',
      } });
    },
  });
  const moves = ({ requests }) => requests.filter((request) => request.method === 'PUT').map((request) => /"writer":"(\w+)"/.exec(request.body)[1]);
  const download = path.join(dir, 'state');

  // an upload or another change of writer is under way on this machine
  await store.db.query('SELECT pg_advisory_lock(hashtext($1))', [MACHINE_LOCK]);
  for (const [name, args] of [['handover', ['--replace']], ['give-back', [download]], ['resume-machine', []]]) {
    const held = await ask(name, args);
    assert.match(held.stderr, /running on this machine/, name);
    assert.deepEqual(moves(held), [], name);
  }
  await store.db.query('SELECT pg_advisory_unlock_all()');

  const ahead = await ask('handover', ['--replace']);
  assert.match(ahead.stderr, /give-back first/);
  assert.deepEqual(moves(ahead), []);
  assert.match((await ask('resume-machine')).stderr, /run give-back first/);

  running = 1;
  const early = await ask('give-back', [download]);
  assert.match(early.stderr, /Capture run is in_progress/);
  assert.deepEqual(moves(early), [SWITCHING, WORKFLOW]);
  assert.equal(fs.existsSync(download), false);

  running = 0;
  const back = await ask('give-back', [download]);
  assert.equal(back.failed, false, back.stderr);
  assert.deepEqual(moves(back), [SWITCHING]);

  // an interrupted give-back leaves the marker switching with a run that may still write
  writer = SWITCHING;
  running = 1;
  for (const [name, args] of [['resume-machine', []], ['handover', ['--replace']]]) {
    const pending = await ask(name, args);
    assert.match(pending.stderr, /Capture run is in_progress/, name);
    assert.equal(pending.requests.some((request) => request.method === 'PUT'), false, name);
  }
  running = 0;

  // the restore cannot be checked here, so the machine does not get to write
  const unchecked = await ask('resume-machine');
  assert.match(unchecked.stderr, /set PG_CONTAINER/);
  assert.deepEqual(moves(unchecked), []);
});

// The approved 9 GB ceiling covers the live side and a trial together.
test('a measure of the whole bucket counts a trial\'s full share for as long as its allowance exists', async (t) => {
  const objects = { 'state/pointer.json': '{"publishedAt":"2000-01-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}' };
  const answer = (req, res) => (req.url.startsWith('/repos/')
    ? (res.writeHead(200, { 'Content-Type': 'application/json' }), res.end('{"total_count":0,"workflow_runs":[]}'))
    : s3(req, res, { objects, sizes: [FREE_TIER_LIMIT_BYTES - 1000] }));
  assert.match((await command(t, 'gate', { answer })).stdout, /running; 0 workflow minutes used/);
  // ended long ago, but a write sent under it may not have landed
  objects['trial/state/allowance.json'] = '{"until":"2000-01-01T00:00:00Z"}';
  assert.match((await command(t, 'gate', { answer })).stdout, /skipped: the bucket holds /);

  const server = http.createServer((req, res) => s3(req, res, { objects, sizes: [500] }));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const at = (sizePrefix) => createB2Storage({ bucket: 'b', endpoint: `http://127.0.0.1:${server.address().port}`, region: 'r', keyId: 'id', applicationKey: 'key', sizePrefix });
  for (const trialBytes of [0, 100]) {
    objects['trial/published/a.jpg'] = 'x'.repeat(trialBytes);
    const others = 500 + objects['state/pointer.json'].length + objects['published/writer.json'].length;
    assert.equal(await at('').bucketBytes(), others + TRIAL_LIMIT_BYTES);
  }
  // the trial's own measure is of what it holds
  assert.equal(await at('trial/').bucketBytes(), 500 + objects['trial/state/allowance.json'].length + 100);
});

// The drill's comment must mean the deliberate failure happened (ADR 0011).
test('a drill says it got to its deliberate failure, and a run that fails setting up does not', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-drill-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [root, reached] of [['', false], ['trial/', true]]) {
    const output = path.join(dir, `output-${reached}`);
    const result = await command(t, 'run', { env: { FAIL_FOR_DRILL: '1', B2_ROOT: root, GITHUB_REF: '', GITHUB_OUTPUT: output }, answer: (req, res) => res.end('{}') });
    assert.equal(result.failed, true);
    assert.equal(fs.existsSync(output) && fs.readFileSync(output, 'utf8') === 'drill=reached\n', reached, result.stderr);
  }
});

test('a drill cannot run against the live data', async (t) => {
  const result = await command(t, 'run', { env: { FAIL_FOR_DRILL: '1' }, answer: (req, res) => res.end('{}') });
  assert.match(result.stderr, /only under trial\//);
});

test('a live run started outside the workflow, which a change of writer could not see, is refused', async (t) => {
  const result = await command(t, 'run', { answer: (req, res) => res.end('{}') });
  assert.match(result.stderr, /only in the Capture workflow/);
  assert.deepEqual(result.requests, []);
});

test('a run of another branch cannot use the live prefixes', async (t) => {
  const result = await command(t, 'gate', { env: { GITHUB_REF: 'refs/heads/tmp/try' }, answer: (req, res) => res.end('{}') });
  assert.match(result.stderr, /writes only under trial\//);
  assert.deepEqual(result.requests, []);
});

test('the alert is still posted when the packages could not be installed', async (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-bare-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  for (const folder of ['scripts', 'src']) fs.cpSync(path.join(REPO, folder), path.join(repo, folder), { recursive: true });
  const result = await command(t, 'alert', {
    repo, env: { RUN_FAILED: '1' },
    answer: (req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(req.method === 'GET' ? '[]' : '{}'); },
  });
  assert.equal(result.failed, false, result.stderr);
  assert.match(result.requests.find((request) => request.method === 'POST').body, /capture-alert/);
});

test('a run is skipped after a publish within 18 hours and at the cost limits, which a person cannot force past', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  const pointer = { publishedAt: '2026-01-09T19:00:00Z' };
  const ask = (changes) => skipReason({ pointer, minutes: 0, bucketBytes: 0, now, writer: WORKFLOW, ...changes });
  assert.match(ask({}), /17\.0 hours ago/);
  assert.equal(ask({ force: true }), null);
  assert.equal(ask({ pointer: { publishedAt: '2026-01-09T17:00:00Z' } }), null);
  assert.equal(MONTHLY_MINUTE_LIMIT, 1600);
  assert.match(ask({ force: true, minutes: 1600 }), /1600 workflow minutes/);
  assert.equal(ask({ force: true, minutes: null }), null);
  assert.equal(FREE_TIER_LIMIT_BYTES, 9 * 1024 ** 3);
  assert.equal(ask({ force: true, bucketBytes: FREE_TIER_LIMIT_BYTES - 1 }), null);
  assert.match(ask({ force: true, bucketBytes: FREE_TIER_LIMIT_BYTES }), /bucket holds/);
  assert.match(ask({ force: true, writer: MACHINE }), /writer is machine/);
  assert.match(ask({ force: true, bucketBytes: TRIAL_LIMIT_BYTES, limitBytes: TRIAL_LIMIT_BYTES }), /bucket holds/);
  // a trial is granted only with room for twice its share
  assert.equal(hasTrialHeadroom(FREE_TIER_LIMIT_BYTES - TRIAL_LIMIT_BYTES), true);
  assert.equal(hasTrialHeadroom(FREE_TIER_LIMIT_BYTES - TRIAL_LIMIT_BYTES + 1), false);
  assert.match(ask({ pointer: null, force: true }), /handed over/);
});

test('each job attempt counts its minutes rounded up, running ones so far', () => {
  const job = (id, from, to, status = 'completed') => ({ run_id: id, run_attempt: 1, status, started_at: `2026-01-01T${from}Z`, completed_at: status === 'completed' ? `2026-01-01T${to}Z` : null });
  const jobs = [job(1, '00:00:00', '00:30:01'), job(2, '01:00:00', '01:00:20'), job(3, '02:00:00', null, 'in_progress')];
  const now = new Date('2026-01-01T02:04:30Z');
  assert.equal(minutesOfJobs(jobs, { now }), 37);
  assert.equal(minutesOfJobs(jobs, { currentRunId: 3, now }), 32);
  // a skipped job, and one still waiting for a runner, are not billed
  const unbilled = [{ ...job(5, '00:00:00', '00:00:00'), conclusion: 'skipped' }, job(6, '00:00:00', null, 'queued')];
  assert.equal(minutesOfJobs([...jobs, ...unbilled], { now }), 37);
  // a second attempt of run 2 is under way: its first attempt was billed
  const attempts = [...jobs, job(2, '00:00:00', '00:03:00'), { ...job(2, '02:00:00', null, 'in_progress'), run_attempt: 2 }];
  assert.equal(minutesOfJobs(attempts, { currentRunId: 2, currentAttempt: 2, now }), 31 + 1 + 3 + 5);
  // last month's job of a run re-run this month: only the attempt that ran this month is billed to it
  const rerun = [{ ...job(4, '00:00:00', '00:09:00'), started_at: '2025-12-31T23:00:00Z', completed_at: '2025-12-31T23:09:00Z' },
    { ...job(4, '01:00:00', '01:04:00'), run_attempt: 2 }];
  assert.equal(minutesOfJobs(rerun, { now, since: new Date('2026-01-01T00:00:00Z') }), 4);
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

  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], { env: { ...process.env, ...settings, SITE_EDITIONS: '/dev/null', MIN_FREE_GB: '0' } })
    .catch((error) => { if (error.code !== 1) throw error; });

  assert.match(fs.readFileSync(path.join(work, 'state/needs-thai-connection.txt'), 'utf8'), /^127\.0\.0\.1 # .*denied/m);
  assert.equal(fs.existsSync(path.join(work, 'state/quarantine.txt')), false);
});

// Intent: THUL-12 part deepen-sites, "warn on issue #73 at 8 GB; keep the 9 GiB stop".
describe('the storage warning', () => {
  const GIB = 1024 ** 3;
  const GB = 1_000_000_000;
  // Runs the gate with the bucket at `bytes`. Returns the requests it made to GitHub's issue 73 comments.
  async function gateAt(t, bytes, { comments = [], env = {}, objects = {} } = {}) {
    const result = await command(t, 'gate', {
      env,
      answer: (req, res) => {
        if (!req.url.startsWith('/repos/')) return s3(req, res, { sizes: [bytes], objects: { 'state/pointer.json': '{"publishedAt":"2026-01-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}', ...objects } });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (req.url.includes('/issues/73/comments')) return res.end(req.method === 'GET' ? JSON.stringify(comments) : '{}');
        res.end(JSON.stringify({ total_count: 0, workflow_runs: [] }));
      },
    });
    const onIssue = result.requests.filter((request) => request.url.includes('/issues/73/comments'));
    return { ...result, read: onIssue.filter((request) => request.method === 'GET'), posted: onIssue.filter((request) => request.method === 'POST') };
  }

  test('nothing is posted, and no comment is read, below 8 GB; one comment is posted from 8 GB while the run still goes ahead', async (t) => {
    const below = await gateAt(t, 8 * GB - 4096);
    assert.deepEqual([below.posted, below.read], [[], []], below.stderr);
    assert.match(below.stdout, /running;/);
    const above = await gateAt(t, 8.1 * GB);
    assert.equal(above.posted.length, 1, above.stderr);
    assert.match(above.posted[0].body, /storage-warning/);
    assert.match(above.posted[0].body, /8\.1 GB/);
    assert.match(above.stdout, /running;/);
  });

  test('the warning is posted once a day, and also when the stop at 9 GiB has already held the run back', async (t) => {
    const said = { body: `${STORAGE_WARN_MARKER}\nthe bucket holds 8.1 GB`, created_at: new Date(Date.now() - 3_600_000).toISOString() };
    assert.deepEqual((await gateAt(t, 8.5 * GB, { comments: [said] })).posted, []);
    const stopped = await gateAt(t, 9.1 * GIB);
    assert.equal(stopped.posted.length, 1);
    assert.match(stopped.stdout, /skipped: the bucket holds/);
    assert.equal(FREE_TIER_LIMIT_BYTES, 9 * GIB);
    assert.equal(STORAGE_WARN_BYTES, 8 * GB);
  });

  test('a trial that is allowed to run, and has its own small share, never warns about the live bucket', async (t) => {
    const allowance = JSON.stringify({ until: new Date(Date.now() + 3_600_000).toISOString() });
    const trial = await gateAt(t, 8.5 * GB, { env: { GITHUB_REF: '', B2_ROOT: 'trial/' }, objects: { 'trial/state/pointer.json': '{"publishedAt":"2026-01-01T00:00:00Z"}', 'trial/published/writer.json': '{"writer":"workflow"}', 'trial/state/allowance.json': allowance } });
    assert.doesNotMatch(trial.stdout, /no verified storage headroom/, trial.stderr);
    assert.deepEqual([trial.posted, trial.read], [[], []]);
  });

  test('a comment from an earlier day does not hold the next one back, and an alert comment is not the warning', () => {
    const now = new Date('2026-01-10T12:00:00Z');
    const old = { body: STORAGE_WARN_MARKER, created_at: '2026-01-09T11:00:00Z' };
    const alert = { body: ALERT_MARKER, created_at: '2026-01-10T11:00:00Z' };
    assert.equal(storageWarningDue({ bucketBytes: STORAGE_WARN_BYTES, comments: [old, alert], now }), true);
    assert.equal(storageWarningDue({ bucketBytes: STORAGE_WARN_BYTES - 1, comments: [], now }), false);
  });
});

// Intent: THUL-12 part deepen-sites: the day's 36 minutes of capture are the same, and what the new sites leave adds pages.
test('the minutes the new sites leave out of the day\'s 36 go to adding pages, and under 4 are not worth a browser', () => {
  assert.equal(CAPTURE_MINUTES, 36);
  assert.equal(backfillMinutes(10), 26);
  assert.equal(backfillMinutes(10.9), 25);
  assert.equal(backfillMinutes(32), 4);
  assert.equal(backfillMinutes(32.5), 0);
  assert.equal(backfillMinutes(40), 0);
  assert.equal(backfillMinutes(5, 20), 15);
});

// Intent: the review of THUL-16, "one deadline for the day's 36 minutes": a slot that took its share and saved nothing still counts.
test('the minutes marked for today come off the day, and another Bangkok day starts again', () => {
  const now = new Date('2026-12-26T08:00:00Z'); // 15:00 on the 26th in Bangkok
  assert.equal(bangkokDay(now), '2026-12-26');
  assert.equal(minutesSpentToday({ day: '2026-12-26', minutes: 25.5 }, now), 25.5);
  assert.equal(minutesSpentToday(null, now), 0);
  assert.equal(minutesSpentToday({ day: '2026-12-25', minutes: 36 }, now), 0, 'yesterday');
  // a slot that began at 23:50 Bangkok on the 25th was marked with the 25th; the next at 00:10 is a new day
  assert.equal(minutesSpentToday({ day: '2026-12-25', minutes: 36 }, new Date('2026-12-25T17:10:00Z')), 0);
  assert.equal(bangkokDay(new Date('2026-12-25T16:50:00Z')), '2026-12-25');
});

test('the collector gets the run budget and a hard stop that comes after it', () => {
  const settings = collectorEnv({ repo: REPO, work: '/w', out: '/w/o', mode: 'new', limit: 12, deadlineAt: 1_000_000, watchdogMin: 20 + WATCHDOG_GRACE_MINUTES });
  assert.deepEqual([settings.RUN_DEADLINE_AT, settings.WATCHDOG_AT, settings.WATCHDOG_MIN], ['1000000', String(1_000_000 + WATCHDOG_GRACE_MINUTES * 60_000), String(20 + WATCHDOG_GRACE_MINUTES)]);
  assert.deepEqual([settings.DEEPEN, collectorEnv({ repo: REPO, work: '/w', out: '/w/o', mode: 'backfill', limit: 5, watchdogMin: 10, deepen: true }).DEEPEN], ['off', 'on']);
  assert.equal('RUN_DEADLINE_AT' in collectorEnv({ repo: REPO, work: '/w', out: '/w/o', mode: 'new', limit: 12, watchdogMin: 40 }), false);
});

test('the collector gets the number of sites to capture at once', () => {
  const settings = (concurrency) => collectorEnv({ repo: REPO, work: '/w', out: '/w/o', mode: 'backfill', limit: 50, watchdogMin: 20, concurrency });
  assert.equal(settings(3).SITE_CONCURRENCY, '3');
  assert.equal(settings(undefined).SITE_CONCURRENCY, '1');
});

test('a collector run is told in one line: pages added, sites, and what the machine was asked for', () => {
  const run = {
    mode: 'backfill', concurrency: 3, maxInFlight: 2, counts: { selected: 4 },
    resources: { cpus: 2, totalMiB: 7600, peakUsedMiB: 3100, minAvailableMiB: 4300, peakCpuPercent: 100, peakLoad1: 3.2 },
    sites: [{ captured: { a: 'u', b: 'v' } }, { captured: {} }, { captured: { c: 'w' } }],
  };
  assert.equal(describeCollectorRun(run), 'backfill: 3 pages from 2 of 4 sites; 2 sites at once at most (asked for 3) on 2 CPUs and 7600 MiB: peak memory in use 3100 MiB (least available 4300), peak CPU 100%, peak load 3.2');
  assert.match(describeCollectorRun({ ...run, resources: undefined }), /^backfill: 3 pages from 2 of 4 sites$/);
});

// Intent: issue #84, Backblaze's daily download cap. What a run reads is counted by key, so the run's summary shows what it costs.
test('what a run downloads from the bucket is counted by key, largest first', async () => {
  const objects = { 'library.json': Buffer.alloc(11 * 1024 ** 2), 'writer.json': Buffer.from('{"writer":"workflow"}') };
  const store = { async get(key) { return objects[key]; }, async getObject(key) { return key in objects ? { bytes: objects[key], etag: 'e' } : null; }, async head() { return { etag: 'e' }; } };
  const tally = new Map();
  const counted = countDownloads(store, tally, 'published/');
  await counted.get('library.json');
  await counted.getObject('writer.json');
  assert.equal(await counted.getObject('missing.json'), null);
  assert.deepEqual((await counted.head('library.json')), { etag: 'e' });
  assert.deepEqual([...tally], [['published/library.json', 11 * 1024 ** 2], ['published/writer.json', 21]]);
  assert.equal(describeDownloads(tally), 'downloaded 11.00 MiB from the bucket: published/library.json 11.00, published/writer.json 0.00 (MiB)');
  assert.equal(describeDownloads(new Map()), 'downloaded 0.00 MiB from the bucket');
});
