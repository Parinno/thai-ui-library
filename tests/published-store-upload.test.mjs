// The upload step against an in-memory stand-in for B2: what it sends, in what order, and when it refuses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { md5Of } from '../src/storage.mjs';
import { uploadPublishedStore } from '../src/published-store-upload.mjs';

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

test('refuses before sending anything when the bucket would pass the limit', async () => {
  const storeDir = storeWith({ 'images/full/a.jpg': 'aaa' });
  const bucket = fakeBucket({}, 100);
  await assert.rejects(uploadPublishedStore({ storage: bucket, storeDir, limitBytes: 105 }), /refusing to upload/);
  assert.deepEqual(bucket.puts, []);
});
