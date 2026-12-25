// Intent: the approved plan THUL-12 part deepen-sites. A site already in the library gets a round of up to 10 new pages
// per backfill and no page it has is taken again; it stays open until it has none left (also after the old limit of
// 3 backfills had closed it). Runs the real collector in Chromium against a stand-in Thai site.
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
async function backfill(t, origin, ledger) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-depth-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${origin}/\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past); // the collector waits out a queue still being written
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'state/captured-hosts.json'), JSON.stringify(ledger));
  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, MODE: 'backfill', LIMIT: '1', QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'),
      CAPTURE_STATE_DIR: path.join(dir, 'state'), SITE_EDITIONS: '/dev/null', PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0' },
  }).catch((error) => { if (error.code !== 1) throw error; });
  const read = (file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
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

test('a site closed by the old limit gets a round of 10 new pages, then the rest, and no page it had is taken again', { timeout: 600_000 }, async (t) => {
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
  assert.equal(entry.complete, false);
  assert.equal(entry.closedBy, undefined);
  assert.equal(entry.backfillRuns, 1, 'the rounds count again from the day it was opened');
  assert.equal(first.run.counts.captured, 1);
  // the home page was opened to read its links and not taken again
  assert.equal(first.results.results.filter((r) => r.pageKind === 'home').length, 0);

  const heldNow = new Set(Object.values(entry.kinds).map((url) => new URL(url).pathname));
  asked.length = 0;
  const second = await backfill(t, origin, first.ledger);
  const again = [...new Set(asked.filter((request) => request.path !== '/').map((request) => request.path))];
  assert.equal(again.filter((p) => heldNow.has(p)).length, 0, `pages the site had were asked for again: ${again.filter((p) => heldNow.has(p))}`);
  assert.equal(again.length, 24 - 10 - 10, again.join());
  assert.equal(Object.keys(second.ledger[HOST].kinds).length, 12 + 14);
  assert.equal(second.ledger[HOST].complete, true);
  assert.equal(second.ledger[HOST].closedBy, 'no-links');
});
