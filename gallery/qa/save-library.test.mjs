// node --test gallery/qa/save-library.test.mjs
//
// Each deployment carries a copy of the library, so its pages open while Backblaze refuses reads. Each test runs the
// build step in a folder of its own, which is kept between builds as Vercel keeps .vercel/cache.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { BUILT_LIBRARY_FILE } from '../lib/built-library.ts';
import { saveLibraryInBuild, startBackblaze } from './support/hosted-gallery.mjs';

const libraryFile = path.join(import.meta.dirname, '../../tests/fixtures/library/library.json');

async function project(t) {
  const storage = await startBackblaze(libraryFile);
  const repository = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-build-'));
  const folder = path.join(repository, 'gallery');
  fs.mkdirSync(folder);
  t.after(async () => {
    await storage.stop();
    fs.rmSync(repository, { recursive: true });
  });
  return {
    storage,
    file: path.join(folder, BUILT_LIBRARY_FILE),
    build: (environment) => saveLibraryInBuild({ storage, folder, environment }),
  };
}

const savedText = (file) => JSON.parse(gunzipSync(fs.readFileSync(file))).text;

test('a build saves the published library, and a later build downloads it only when it changed', async (t) => {
  const { storage, file, build } = await project(t);
  assert.equal((await build()).code, 0);
  assert.equal(savedText(file), fs.readFileSync(libraryFile, 'utf8'));
  assert.equal((await build()).code, 0);
  assert.equal(storage.downloads, 1);
});

test('a build that Backblaze refuses keeps the copy an earlier build saved', async (t) => {
  const { storage, file, build } = await project(t);
  await build();
  storage.refusesReads = true;
  assert.equal((await build('production')).code, 0);
  assert.equal(savedText(file), fs.readFileSync(libraryFile, 'utf8'));
});

test('without any copy, a production build fails and a preview build goes on', async (t) => {
  const { storage, file, build } = await project(t);
  storage.refusesReads = true;
  const production = await build('production');
  assert.notEqual(production.code, 0, 'a deployment that cannot open a page does not replace the live one');
  assert.match(production.log, /Redeploy when it answers/);
  assert.equal((await build('preview')).code, 0);
  assert.equal(fs.existsSync(file), false);
});

test('a damaged copy is downloaded again', async (t) => {
  const { storage, file, build } = await project(t);
  await build();
  fs.writeFileSync(file, 'not a library');
  assert.equal((await build()).code, 0);
  assert.equal(savedText(file), fs.readFileSync(libraryFile, 'utf8'));
  assert.equal(storage.downloads, 2);
});
