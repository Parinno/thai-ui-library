// Local cleanup after an upload: which raw shots and capture shots may go, against an in-memory stand-in for B2
// and a fake database. Nothing is deleted unless every check passes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bangkokDate, cleanupLocalCopies } from '../src/local-cleanup.mjs';

const NOW = new Date('2026-11-08T05:00:00Z'); // 12:00 on 2026-11-08 in Bangkok

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

// storage/raw/<name>.jpg, a store with the given images, and the bucket listing for the given keys.
function setup({ rawShots, versions, bucketKeys, localImages }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cleanup-'));
  const storageDir = path.join(root, 'storage');
  const storeDir = path.join(root, 'store');
  const capturesDir = path.join(root, 'captures');
  for (const name of rawShots) write(path.join(storageDir, 'raw', name), 'r'.repeat(100));
  for (const [key, size] of Object.entries(localImages)) write(path.join(storeDir, key), 'i'.repeat(size));
  const bucket = { async list() { return Object.entries(bucketKeys).map(([key, size]) => ({ key, size, md5: 'x' })); } };
  const db = { async query() { return { rows: versions }; } };
  return { root, storageDir, storeDir, capturesDir, bucket, db };
}

const version = (rawName, overrides = {}) => ({ raw_key: `raw/${rawName}`, blur_state: 'done', image_key_blurred: `images/full/${rawName}`, image_key_public: `images/public/${rawName}`, ...overrides });
const clean = (env, extra = {}) => cleanupLocalCopies({ ...env, runs: [], status: { runs: {} }, now: NOW, ...extra });
const exists = (...parts) => fs.existsSync(path.join(...parts));

test('Bangkok date rolls over at 17:00 UTC', () => {
  assert.equal(bangkokDate(new Date('2026-11-07T16:59:00Z')), '2026-11-07');
  assert.equal(bangkokDate(new Date('2026-11-07T17:00:00Z')), '2026-11-08');
});

test('a raw shot goes only when every Version is done and both images are on B2 with the local size', async () => {
  const env = setup({
    rawShots: ['ok.jpg', 'pending.jpg', 'wrongsize.jpg', 'notonb2.jpg', 'norow.jpg', 'oneoftwo.jpg'],
    versions: [
      version('ok.jpg'),
      version('pending.jpg', { blur_state: 'pending', image_key_blurred: null, image_key_public: null }),
      version('wrongsize.jpg'),
      version('notonb2.jpg'),
      version('oneoftwo.jpg'),
      version('oneoftwo.jpg', { blur_state: 'failed' }),
    ],
    // notonb2's public file is not staged: a staged file that is absent from B2 refuses the whole cleanup.
    localImages: Object.fromEntries([
      ...['ok', 'wrongsize', 'oneoftwo'].flatMap((n) => [[`images/full/${n}.jpg`, 10], [`images/public/${n}.jpg`, 5]]),
      ['images/full/notonb2.jpg', 10],
    ]),
    bucketKeys: {
      'images/full/ok.jpg': 10, 'images/public/ok.jpg': 5,
      'images/full/wrongsize.jpg': 11, 'images/public/wrongsize.jpg': 5,
      'images/full/oneoftwo.jpg': 10, 'images/public/oneoftwo.jpg': 5,
      'images/full/notonb2.jpg': 10,
    },
  });
  const report = await clean(env);
  assert.equal(report.raw.files, 1);
  assert.equal(report.raw.bytes, 100);
  assert.deepEqual(fs.readdirSync(path.join(env.storageDir, 'raw')).sort(), ['norow.jpg', 'notonb2.jpg', 'oneoftwo.jpg', 'pending.jpg', 'wrongsize.jpg']);
  assert.deepEqual(report.raw.kept, { 'a Version is not done': 2, 'image size differs from B2': 1, 'image not on B2': 1, 'no Version in the database': 1 });
  assert.ok(exists(env.storeDir, 'images/full/ok.jpg'), 'published images stay on this Mac');
});

test('a raw shot goes when the published images are on B2 and the local copies are already gone', async () => {
  const env = setup({
    rawShots: ['ok.jpg'],
    versions: [version('ok.jpg')],
    localImages: {},
    bucketKeys: { 'images/full/ok.jpg': 10, 'images/public/ok.jpg': 5 },
  });
  let lists = 0;
  const listing = new Map([
    ['images/full/ok.jpg', { key: 'images/full/ok.jpg', size: 10 }],
    ['images/public/ok.jpg', { key: 'images/public/ok.jpg', size: 5 }],
  ]);
  env.bucket.list = async () => { lists++; return []; };
  const report = await clean(env, { listed: listing });
  assert.equal(lists, 0, 'a listing the caller already has is not fetched again');
  assert.equal(report.raw.files, 1);
  assert.equal(exists(env.storageDir, 'raw/ok.jpg'), false);
});

test('cleanup refuses to delete anything when a staged image is not on B2', async () => {
  const env = setup({
    rawShots: ['ok.jpg'],
    versions: [version('ok.jpg')],
    localImages: { 'images/full/ok.jpg': 10, 'images/public/ok.jpg': 5, 'images/full/left-behind.jpg': 8 },
    bucketKeys: { 'images/full/ok.jpg': 10, 'images/public/ok.jpg': 5 },
  });
  await assert.rejects(() => clean(env), /refusing cleanup: 1 staged image/);
  assert.ok(exists(env.storageDir, 'raw/ok.jpg'));
  assert.ok(exists(env.storeDir, 'images/full/left-behind.jpg'));
});

test('dry run counts what would go and deletes nothing', async () => {
  const env = setup({ rawShots: ['ok.jpg'], versions: [version('ok.jpg')], localImages: { 'images/full/ok.jpg': 10, 'images/public/ok.jpg': 5 }, bucketKeys: { 'images/full/ok.jpg': 10, 'images/public/ok.jpg': 5 } });
  const report = await clean(env, { dryRun: true });
  assert.equal(report.raw.files, 1);
  assert.ok(exists(env.storageDir, 'raw/ok.jpg'));
});

test('capture shots go for a finished day before today; results.json stays', async () => {
  const env = setup({ rawShots: [], versions: [], bucketKeys: {}, localImages: {} });
  for (const day of ['2026-11-06', '2026-11-07', '2026-11-08']) {
    write(path.join(env.capturesDir, day, 'shots/a.jpg'), 's'.repeat(40));
    write(path.join(env.capturesDir, day, 'results.json'), '{}');
  }
  const runs = [{ runId: 'r6', config: { out: path.join(env.capturesDir, '2026-11-06') } }, { runId: 'r7', config: { out: path.join(env.capturesDir, '2026-11-07') } }, { runId: 'r8', config: { out: path.join(env.capturesDir, '2026-11-08') } }];
  const status = { runs: { r6: { state: 'done' }, r7: { state: 'retrying' }, r8: { state: 'done' } } };
  const report = await clean(env, { runs, status });
  assert.deepEqual(report.shots.folders.map((f) => [f.folder, f.deleted ?? f.kept]), [['2026-11-06', 1], ['2026-11-07', 'a collector run is not done'], ['2026-11-08', 'today or later']]);
  assert.equal(exists(env.capturesDir, '2026-11-06/shots/a.jpg'), false);
  assert.ok(exists(env.capturesDir, '2026-11-06/results.json'));
  assert.ok(exists(env.capturesDir, '2026-11-07/shots/a.jpg'));
  assert.ok(exists(env.capturesDir, '2026-11-08/shots/a.jpg'));
});

test('a day with one unfinished run among done ones, or with no run record, keeps its shots', async () => {
  const env = setup({ rawShots: [], versions: [], bucketKeys: {}, localImages: {} });
  for (const day of ['2026-11-05', '2026-11-06']) write(path.join(env.capturesDir, day, 'shots/a.jpg'), 's');
  const out5 = path.join(env.capturesDir, '2026-11-05');
  const runs = [{ runId: 'a', config: { out: out5 } }, { runId: 'b', config: { out: out5 } }];
  const report = await clean(env, { runs, status: { runs: { a: { state: 'done' } } } });
  assert.equal(report.shots.files, 0);
  assert.deepEqual(report.shots.folders.map((f) => f.kept), ['a collector run is not done', 'no collector run record for the folder']);
});

test('a zero-capture run does not block cleanup once the run that captured shots is done', async () => {
  const env = setup({ rawShots: [], versions: [], bucketKeys: {}, localImages: {} });
  const day = path.join(env.capturesDir, '2026-11-06');
  write(path.join(day, 'shots/a.jpg'), 's'.repeat(40));
  write(path.join(day, 'shots/notes.txt'), 'keep');
  write(path.join(day, 'results.json'), '{}');
  const runs = [
    { runId: 'morning', config: { out: day }, counts: { captured: 4 } },
    { runId: 'backfill', config: { out: day }, counts: { captured: 0 } },
  ];
  const status = { runs: { morning: { state: 'done' }, backfill: { state: 'nothing_to_do', reason: 'collector status failure, captured 0' } } };
  const report = await clean(env, { runs, status });
  assert.deepEqual(report.shots.folders.map((f) => [f.folder, f.deleted]), [['2026-11-06', 1]]);
  assert.equal(exists(day, 'shots/a.jpg'), false);
  assert.ok(exists(day, 'shots/notes.txt'), 'only the jpg shots are removed');
  assert.ok(exists(day, 'results.json'));
});

test('a run that captured shots still blocks cleanup when a zero-capture run shares the folder', async () => {
  const env = setup({ rawShots: [], versions: [], bucketKeys: {}, localImages: {} });
  for (const day of ['2026-11-04', '2026-11-05', '2026-11-06']) write(path.join(env.capturesDir, day, 'shots/a.jpg'), 's');
  const out = (day) => path.join(env.capturesDir, day);
  const runs = [
    { runId: 'retrying', config: { out: out('2026-11-04') }, counts: { captured: 2 } },
    { runId: 'empty-4', config: { out: out('2026-11-04') }, counts: { captured: 0 } },
    { runId: 'contradiction', config: { out: out('2026-11-05') }, counts: { captured: 3 } },
    { runId: 'only-empty', config: { out: out('2026-11-06') }, counts: { captured: 0 } },
  ];
  const status = {
    runs: {
      retrying: { state: 'retrying' },
      'empty-4': { state: 'nothing_to_do' },
      contradiction: { state: 'nothing_to_do' },
      'only-empty': { state: 'nothing_to_do', reason: 'collector status failure, captured 0' },
    },
  };
  const report = await clean(env, { runs, status });
  assert.deepEqual(report.shots.folders.map((f) => [f.folder, f.deleted ?? f.kept]), [
    ['2026-11-04', 'a collector run is not done'],
    ['2026-11-05', 'a collector run is not done'],
    ['2026-11-06', 1],
  ]);
  assert.ok(exists(env.capturesDir, '2026-11-04/shots/a.jpg'));
  assert.ok(exists(env.capturesDir, '2026-11-05/shots/a.jpg'));
  assert.equal(exists(env.capturesDir, '2026-11-06/shots/a.jpg'), false);
});

test('a live run that has captured 0 so far still blocks cleanup', async () => {
  const env = setup({ rawShots: [], versions: [], bucketKeys: {}, localImages: {} });
  const day = path.join(env.capturesDir, '2026-11-06');
  write(path.join(day, 'shots/a.jpg'), 's');
  const runs = [
    { runId: 'morning', config: { out: day }, status: 'success', endedAt: '2026-11-06T01:00:00Z', counts: { captured: 4 } },
    { runId: 'backfill', config: { out: day }, status: 'running', endedAt: null, counts: { captured: 0 } },
  ];
  const report = await clean(env, { runs, status: { runs: { morning: { state: 'done' } } } });
  assert.equal(report.shots.files, 0);
  assert.equal(report.shots.folders[0].kept, 'a collector run is not done');
  assert.ok(exists(day, 'shots/a.jpg'));
});

test('a finished run that captured 0 does not block, even before nothing_to_do is recorded', async () => {
  const env = setup({ rawShots: [], versions: [], bucketKeys: {}, localImages: {} });
  const day = path.join(env.capturesDir, '2026-11-06');
  write(path.join(day, 'shots/a.jpg'), 's');
  const runs = [
    { runId: 'morning', config: { out: day }, status: 'success', endedAt: '2026-11-06T01:00:00Z', counts: { captured: 4 } },
    { runId: 'backfill', config: { out: day }, status: 'failure', endedAt: '2026-11-06T02:00:00Z', counts: { captured: 0 } },
  ];
  const report = await clean(env, { runs, status: { runs: { morning: { state: 'done' } } } });
  assert.equal(report.shots.files, 1);
  assert.equal(exists(day, 'shots/a.jpg'), false);
});

test('the known-shots folder is never touched, even when it is dated and its runs are done', async () => {
  const env = setup({ rawShots: [], versions: [], bucketKeys: {}, localImages: {} });
  const folder = path.join(env.capturesDir, '2026-11-01');
  write(path.join(folder, 'shots/a.jpg'), 's');
  const runs = [{ runId: 'k', config: { out: folder } }];
  const report = await clean(env, { runs, status: { runs: { k: { state: 'done' } } }, knownShotFolders: [path.join(folder, 'shots')] });
  assert.equal(report.shots.files, 0);
  assert.ok(exists(folder, 'shots/a.jpg'));
});
