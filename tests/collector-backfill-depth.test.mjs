// Intent: the approved plan THUL-12 part deepen-sites, with the captain's free choice: a site already in the library gets
// at most 10 more pages in all, no page it has is taken again, and it is then closed (also after the old limit of 3
// backfills had closed it). Runs the real collector in Chromium against a stand-in Thai site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { pageName } from '../collector/page-chooser.mjs';
import { REPO } from './support/repo.mjs';
import { startThaiSites } from './support/thai-sites.mjs';
import './support/fast-collector.mjs';

const HOST = 'alfa.localhost';

// One backfill run of the site, from the given ledger. Returns the ledger and the run's own record afterwards.
async function backfill(t, origin, ledger, settings = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-depth-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${origin}/\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past); // the collector waits out a queue still being written
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'state/captured-hosts.json'), JSON.stringify(ledger));
  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, DEEPEN: 'on', MODE: 'backfill', LIMIT: '1', QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'),
      CAPTURE_STATE_DIR: path.join(dir, 'state'), SITE_EDITIONS: '/dev/null', PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0', ...settings },
  }).catch((error) => { if (![1, 3].includes(error.code)) throw error; });
  const read = (file) => (fs.existsSync(path.join(dir, file)) ? JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) : null);
  return { ledger: read('state/captured-hosts.json'), run: read('state/last-run.json'), results: read('out/results.json') };
}

// What the ledger holds after a capture that took the home page, the not-found page and the first `held` pages, closed by the
// limit of 3 backfills as the 383 sites of the library were.
function closedByTheOldLimit(origin, pages, held) {
  const urls = { home: `${origin}/`, 'not-found': `${origin}/this-page-does-not-exist` };
  for (const { path: p } of pages.slice(0, held)) urls[pageName(`${origin}${p}`)] = `${origin}${p}`;
  const all = Object.values(urls);
  return { [HOST]: { capturedOn: '2026-12-01', out: '/gone', runId: 'old', kinds: urls, addresses: { desktop: all, mobile: all }, complete: true, backfillRuns: 3, lastBackfillOn: '2026-12-10' } };
}

test('a site closed by the old limit gets 10 new pages and no more, and no page it had is taken again', { timeout: 600_000 }, async (t) => {
  const { pages, asked, origin: at } = await startThaiSites(t, { count: 24 });
  const origin = at('alfa');
  const heldPaths = new Set(['/this-page-does-not-exist', ...pages.slice(0, 10).map((page) => page.path)]);
  const before = closedByTheOldLimit(origin, pages, 10);

  const first = await backfill(t, origin, before);
  const taken = [...new Set(asked.filter((request) => request.path !== '/').map((request) => request.path))];
  assert.equal(taken.filter((p) => heldPaths.has(p)).length, 0, `pages the site had were asked for again: ${taken.filter((p) => heldPaths.has(p))}`);
  assert.equal(taken.length, 10, `${taken.length} pages asked for: ${taken}`);
  const entry = first.ledger[HOST];
  assert.equal(Object.keys(entry.kinds).length, 12 + 10);
  for (const [kind, url] of Object.entries(before[HOST].kinds)) assert.equal(entry.kinds[kind], url, `${kind} kept`);
  assert.deepEqual([entry.complete, entry.closedBy, entry.deepenFrom], [true, 'free-allowance', 12], 'the free 10 are used up, so it is closed');
  assert.equal(entry.backfillRuns, 1, 'the rounds count again from the day it was opened');
  assert.equal(first.run.counts.captured, 1);
  // the home page was opened to read its links and not taken again
  assert.equal(first.results.results.filter((r) => r.pageKind === 'home').length, 0);

  asked.length = 0;
  const second = await backfill(t, origin, first.ledger);
  assert.deepEqual(asked, [], 'a site that used its 10 pages is not visited again');
  assert.deepEqual(second.ledger[HOST].kinds, entry.kinds);
});

// Intent: a page the site already has is never taken again (THUL-16 brief, "ไม่เก็บหน้าซ้ำ"). The ledger knows a page by where its
// shot ended up after redirects, which the link that led there may not say; the priority picks must honour that too.
test('a link named like a page kind that leads to an address the site already holds is not opened', { timeout: 300_000 }, async (t) => {
  const { pages, asked, origin: at } = await startThaiSites(t, { count: 6, extraLinks: [{ href: '/qorin/paa', text: 'contact us' }] });
  const origin = at('alfa');
  const ledger = closedByTheOldLimit(origin, pages, 0);
  const held = `${origin}/qorin/paa`;
  const heldOnMobile = `${origin}/velta/qba`;
  const all = ledger[HOST].addresses.desktop;
  // reached from another link or a redirect, so no kind names them; one at desktop size, one only at mobile size
  ledger[HOST].addresses = { desktop: [...all, held], mobile: [...all, heldOnMobile] };
  await backfill(t, origin, ledger);
  assert.deepEqual(asked.filter((request) => ['/qorin/paa', '/velta/qba'].includes(request.path)), [], 'a held address was opened again');
  assert.ok(asked.some((request) => !['/', '/qorin/paa', '/velta/qba', '/this-page-does-not-exist'].includes(request.path)), 'the other pages were taken');
});

// Intent: the free 10 are counted by what the library takes in (the review of THUL-16): a page shot at desktop size only is
// published, so it must use up one of the 10 too.
test('pages shot at one size only count against the free 10', { timeout: 300_000 }, async (t) => {
  const { pages, origin: at } = await startThaiSites(t, { count: 24, thinOnMobile: true });
  const origin = at('alfa');
  const ledger = closedByTheOldLimit(origin, pages, 10);
  const { ledger: after, results } = await backfill(t, origin, ledger);
  const entry = after[HOST];
  assert.equal(Object.keys(entry.kinds).length, 12 + 10, 'ten more pages, not more');
  assert.deepEqual([entry.complete, entry.closedBy], [true, 'free-allowance']);
  const shot = new Set(results.results.filter((r) => r.viewport === 'desktop' && r.shot === 'ok').map((r) => r.pageKind));
  assert.equal(shot.size, 10, 'ten pages reached the library');
});

// Intent: THUL-16 review, "no change to the live library before consent": without deepening a page shot at one size does not count, as before.
test('with deepening off a page shot at one size only is not kept', { timeout: 300_000 }, async (t) => {
  const { pages, origin: at } = await startThaiSites(t, { count: 24, thinOnMobile: true });
  const origin = at('alfa');
  const ledger = closedByTheOldLimit(origin, pages, 10);
  ledger[HOST].complete = false;
  ledger[HOST].backfillRuns = 0;
  const { ledger: after } = await backfill(t, origin, ledger, { DEEPEN: 'off' });
  assert.equal(Object.keys(after[HOST].kinds).length, 12, 'a one-size page was counted');
});
