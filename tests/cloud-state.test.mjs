// The scheduled run's state and library writes (src/cloud-state.mjs): one writer at a time, state sets kept and pruned,
// nothing shrinking the library, the bucket's size, and what a run downloads. Intent: the approved plan for it (ADR 0011).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { clearTrialLeftovers, commitRun, loadState, lossProblem, movePointer, pruneSets, readPointer, saveSet, manifestOf, setIdOf } from '../src/cloud-state.mjs';
import { countDownloads, describeDownloads } from '../src/download-tally.mjs';
import { createB2Storage, md5Of } from '../src/storage.mjs';
import { setWriter, MACHINE, SWITCHING, WORKFLOW } from '../src/writer.mjs';
import { bucket } from './support/cloud.mjs';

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

test('only a trial with no library is emptied of what an unfinished run left', async () => {
  const published = bucket();
  await published.put('images/full/a.jpg', Buffer.from('image'));
  assert.equal(await clearTrialLeftovers(published, { root: '', libraryMd5: null }), 0);
  assert.equal(await clearTrialLeftovers(published, { root: 'trial/', libraryMd5: 'abc' }), 0);
  assert.equal(published.objects.size, 1);
  assert.equal(await clearTrialLeftovers(published, { root: 'trial/', libraryMd5: null }), 1);
  assert.equal(published.objects.size, 0);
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
