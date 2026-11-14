import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { b2ConfigFromEnv, createB2Storage, createLocalFolderStorage } from '../src/storage.mjs';

// Real B2 is opt-in. A developer shell, or ~/thai-ui-library-data/.env, must not spend the $0 cap during tests.
const liveB2 = process.env.B2_STORAGE_TEST === '1';
const credentialsFile = path.join(os.homedir(), 'thai-ui-library-data/.env');
if (liveB2 && !process.env.B2_BUCKET && fs.existsSync(credentialsFile)) process.loadEnvFile(credentialsFile);
const b2Config = liveB2 ? b2ConfigFromEnv() : null;
const b2Skip = b2Config ? false : 'Backblaze B2 storage tests are opt-in: set B2_STORAGE_TEST=1 and the B2_* settings';

const testPrefix = `storage-test-${Date.now()}-${crypto.randomUUID()}/`;
const implementations = [
  { name: 'local folder', skip: false, create: () => createLocalFolderStorage(fs.mkdtempSync(path.join(os.tmpdir(), 'storage-'))) },
  { name: 'Backblaze B2', skip: b2Skip, create: () => createB2Storage({ ...b2Config, prefix: testPrefix }) },
];

for (const { name, skip, create } of implementations) {
  test(`${name} storage keeps bytes under their key and reads them back`, { skip }, async () => {
    const storage = create();
    const bytes = Buffer.from('image bytes');

    await storage.put('screens/abc.jpg', bytes, 'image/jpeg');

    assert.equal(await storage.exists('screens/abc.jpg'), true);
    assert.equal(await storage.exists('screens/missing.jpg'), false);
    assert.deepEqual(await storage.get('screens/abc.jpg'), bytes);
  });

  test(`${name} storage refuses keys that escape its folder`, { skip }, async () => {
    await assert.rejects(create().put('../outside.jpg', Buffer.from('x'), 'image/jpeg'));
  });
}

test('Backblaze B2 storage has no local path and says so', { skip: b2Skip }, () => {
  assert.throws(() => createB2Storage({ ...b2Config, prefix: testPrefix }).pathOf('a.jpg'), /no local path/);
});

test('Backblaze B2 storage lists what is under its prefix', { skip: b2Skip }, async () => {
  const storage = createB2Storage({ ...b2Config, prefix: testPrefix });
  const listed = await storage.list();
  assert.deepEqual(listed.map((object) => object.key).sort(), ['screens/abc.jpg']);
  assert.equal(listed[0].size, Buffer.from('image bytes').length);
  assert.ok(await storage.bucketBytes() >= listed[0].size);
});

// Deletes everything the B2 tests wrote, pass or fail.
after(async () => {
  if (b2Skip) return;
  const { S3Client, ListObjectsV2Command, DeleteObjectsCommand } = await import('@aws-sdk/client-s3');
  const client = new S3Client({ endpoint: b2Config.endpoint, region: b2Config.region, forcePathStyle: true, credentials: { accessKeyId: b2Config.keyId, secretAccessKey: b2Config.applicationKey } });
  const { Contents = [] } = await client.send(new ListObjectsV2Command({ Bucket: b2Config.bucket, Prefix: testPrefix }));
  if (Contents.length) await client.send(new DeleteObjectsCommand({ Bucket: b2Config.bucket, Delete: { Objects: Contents.map(({ Key }) => ({ Key })) } }));
});
