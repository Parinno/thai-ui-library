// npm run build && node --test qa/cold-start.test.mjs
//
// Issue #91: with Backblaze's daily cap used up, every page that lists the library answered 500 from a new server
// process. The last saved library is in Vercel's shared cache, which only a request can reach.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILT_LIBRARY_FILE } from '../lib/built-library.ts';
import { saveLibraryInBuild, startBackblaze, startGallery } from './support/hosted-gallery.mjs';

const libraryFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures/library/library.json');
const builtCopy = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', BUILT_LIBRARY_FILE);
const HOUR_MS = 60 * 60 * 1000;

let storage;
let sharedCache;

before(async () => {
  fs.rmSync(builtCopy, { force: true });
  storage = await startBackblaze(libraryFile);
  sharedCache = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-shared-cache-'));
  const earlier = await startGallery({ storage, sharedCache });
  const response = await fetch(`${earlier.url}/website`);
  await earlier.stop();
  assert.equal(response.status, 200);
  assert.equal(storage.downloads, 1);
});

after(async () => {
  await storage.stop();
  fs.rmSync(builtCopy, { force: true });
  fs.rmSync(sharedCache, { recursive: true });
});

test('a new server process uses the saved library instead of downloading it again', async (t) => {
  const gallery = await startGallery({ storage, sharedCache, clockAheadMs: HOUR_MS });
  t.after(gallery.stop);
  const response = await fetch(`${gallery.url}/website`);
  assert.equal(response.status, 200);
  assert.equal(storage.downloads, 1, 'library.json is downloaded again only when it has changed');
});

// Each page gets a process of its own, because any earlier request would have loaded the library for it. The title is
// checked too: a page reads the library for it separately, and can answer 200 without one.
const pages = [
  { address: '/website', title: 'Website Products', shows: 'Example Bank' },
  { address: '/website/flows', title: 'Website Flows', shows: 'No Flows yet' },
  { address: '/website/flows/Sign%20up', status: 404 }, // the example library has no Flows
  { address: '/website/patterns', title: 'Website patterns', shows: 'Fund list' },
  { address: '/website/patterns/fund-list', title: 'Fund list — Thai Website Sections', shows: 'Example Bank' },
  { address: '/website/example-bank.test', status: 307, leadsTo: '/website/example-bank.test/2026-11' },
  { address: '/website/example-bank.test/2026-10', title: 'Example Bank, October 2026 — Website pages', shows: 'example-bank.test' },
  { address: '/website/example-bank.test/2026-10/patterns', title: 'Example Bank, October 2026 — Website Screens', shows: 'Fund list' },
  { address: '/website/example-bank.test/2026-10/flows', title: 'Example Bank Flows, October 2026 — Website', shows: 'No Flows yet' },
  { address: '/screens/example-bank.test__funds__desktop__t0', title: 'Fund list · Example Bank', shows: 'example-bank.test' },
];

for (const { address, status = 200, title, shows, leadsTo } of pages) {
  test(`${address} opens as the first request of a process that starts while Backblaze refuses reads`, async (t) => {
    storage.refusesReads = true;
    storage.refused = 0;
    const gallery = await startGallery({ storage, sharedCache, clockAheadMs: HOUR_MS });
    t.after(gallery.stop);
    const response = await fetch(gallery.url + address, { redirect: 'manual' });
    const body = await response.text();
    assert.equal(response.status, status, gallery.log.join(''));
    if (title) assert.equal(body.match(/<title>([^<]*)/)?.[1], `${title} · Thai UI Library`);
    if (shows) assert.ok(body.includes(shows), `the page shows "${shows}"`);
    if (leadsTo) assert.ok(response.headers.get('location')?.startsWith(leadsTo));
    assert.equal(storage.refused, 1, 'the process asked Backblaze once and was refused');
  });
}

// Vercel dropped the shared copy twelve minutes after the live site had opened pages from it, and every new process
// answered 500 until Backblaze gave reads again.
test('pages open when the shared cache has lost the library and Backblaze refuses reads', async (t) => {
  storage.refusesReads = false;
  assert.equal((await saveLibraryInBuild({ storage })).code, 0);
  storage.refusesReads = true;
  const emptyCache = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-empty-cache-'));
  t.after(() => fs.rmSync(emptyCache, { recursive: true }));
  const gallery = await startGallery({ storage, sharedCache: emptyCache, clockAheadMs: HOUR_MS });
  t.after(gallery.stop);
  for (const address of ['/website', '/website/patterns/fund-list', '/website/example-bank.test/2026-10']) {
    const response = await fetch(gallery.url + address);
    assert.equal(response.status, 200, gallery.log.join(''));
    assert.ok((await response.text()).includes('Example Bank'));
  }
});

test('a new process downloads nothing while the library is the one its deployment was built with', async (t) => {
  storage.refusesReads = false;
  assert.equal((await saveLibraryInBuild({ storage })).code, 0);
  const emptyCache = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-empty-cache-'));
  t.after(() => fs.rmSync(emptyCache, { recursive: true }));
  storage.downloads = 0;
  const gallery = await startGallery({ storage, sharedCache: emptyCache, clockAheadMs: HOUR_MS });
  t.after(gallery.stop);
  assert.equal((await fetch(`${gallery.url}/website`)).status, 200);
  assert.equal(storage.downloads, 0);
});
