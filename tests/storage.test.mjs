import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLocalFolderStorage } from '../src/storage.mjs';

test('local folder storage keeps bytes under their key and reads them back', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'storage-'));
  const storage = createLocalFolderStorage(root);
  const bytes = Buffer.from('image bytes');

  await storage.put('screens/abc.jpg', bytes, 'image/jpeg');

  assert.equal(await storage.exists('screens/abc.jpg'), true);
  assert.equal(await storage.exists('screens/missing.jpg'), false);
  assert.deepEqual(await storage.get('screens/abc.jpg'), bytes);
});

test('local folder storage refuses keys that escape its folder', async () => {
  const storage = createLocalFolderStorage(fs.mkdtempSync(path.join(os.tmpdir(), 'storage-')));
  await assert.rejects(storage.put('../outside.jpg', Buffer.from('x'), 'image/jpeg'));
});
