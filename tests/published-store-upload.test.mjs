// The upload step against an in-memory stand-in for B2: what it sends, in what order, and when it refuses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { md5Of } from '../src/storage.mjs';
import { uploadPublishedStore } from '../src/published-store-upload.mjs';
import { TRIAL_LIMIT_BYTES } from '../src/cloud-gates.mjs';

function fakeBucket(existing = {}, otherBytes = 0) {
  const objects = new Map(Object.entries(existing));
  const puts = [];
  return {
    puts,
    async list() { return [...objects].map(([key, bytes]) => ({ key, size: bytes.length, md5: md5Of(bytes) })); },
    async bucketBytes() { return otherBytes + [...objects.values()].reduce((sum, bytes) => sum + bytes.length, 0); },
    async put(key, bytes, contentType, options) { puts.push({ key, contentType, ...options }); objects.set(key, bytes); },
  };
}

function storeWith(images) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'store-'));
  for (const [key, text] of Object.entries(images)) {
    fs.mkdirSync(path.dirname(path.join(dir, key)), { recursive: true });
    fs.writeFileSync(path.join(dir, key), text);
  }
  fs.writeFileSync(path.join(dir, 'library.json'), '{"screens":[]}');
  return dir;
}

test('uploads only missing images, library.json last, and nothing the second time', async () => {
  const storeDir = storeWith({ 'images/full/a.jpg': 'aaa', 'images/public/b.jpg': 'bbb' });
  const bucket = fakeBucket({ 'images/full/a.jpg': Buffer.from('aaa') });

  const first = await uploadPublishedStore({ storage: bucket, storeDir });
  assert.deepEqual(bucket.puts.map((put) => put.key), ['images/public/b.jpg', 'library.json']);
  assert.match(bucket.puts[0].cacheControl, /immutable/);
  assert.equal(first.imagesUploaded, 1);
  assert.equal(first.imagesAlreadyThere, 1);

  bucket.puts.length = 0;
  const second = await uploadPublishedStore({ storage: bucket, storeDir });
  assert.deepEqual(bucket.puts, []);
  assert.equal(second.libraryUploaded, false);
});

test('an empty staging directory uploads library.json only, and reuses a listing it was given', async () => {
  const storeDir = storeWith({});
  fs.rmSync(path.join(storeDir, 'images'), { recursive: true, force: true });
  const bucket = fakeBucket({ 'images/full/already.jpg': Buffer.from('keep') });
  const listed = new Map((await bucket.list()).map((object) => [object.key, object]));
  let lists = 0;
  bucket.list = async () => { lists++; return []; };
  const report = await uploadPublishedStore({ storage: bucket, storeDir, listed });
  assert.equal(lists, 0);
  assert.equal(report.imagesUploaded, 0);
  assert.deepEqual(bucket.puts.map((put) => put.key), ['library.json']);
  assert.equal(bucket.puts.length, 1);
  const stillThere = await listed.has('images/full/already.jpg');
  assert.equal(stillThere, true, 'upload does not drop objects that are not in the staging directory');
});

test('refuses before sending anything when the bucket would pass the limit', async () => {
  const storeDir = storeWith({ 'images/full/a.jpg': 'aaa' });
  const bucket = fakeBucket({}, 100);
  await assert.rejects(uploadPublishedStore({ storage: bucket, storeDir, limitBytes: 105 }), /refusing to upload/);
  assert.deepEqual(bucket.puts, []);
});

// The approved 9 GB ceiling: an upload under way when a trial is granted must fit in the room the grant left.
test('one upload adds no more than the share a trial grant leaves free for it', async (t) => {
  const storeDir = storeWith({ 'images/full/a.jpg': '' });
  t.after(() => fs.rmSync(storeDir, { recursive: true, force: true }));
  fs.truncateSync(path.join(storeDir, 'images/full/a.jpg'), TRIAL_LIMIT_BYTES);
  const bucket = fakeBucket();
  await assert.rejects(uploadPublishedStore({ storage: bucket, storeDir }), /one upload may add/);
  assert.deepEqual(bucket.puts, []);
});
