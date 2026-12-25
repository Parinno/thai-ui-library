// Intent: the approved plan THUL-12 part deepen-sites, "capture up to 3 different sites at once, still 3 s between pages of
// one site", run on a real browser against stand-in Thai sites. If the machine cannot hold three, one site at a time.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { REPO } from './support/repo.mjs';
import { startThaiSites } from './support/thai-sites.mjs';
import './support/fast-collector.mjs';

const HOSTS = ['alfa', 'bravo', 'delta', 'echo'];

// The most sites with a visit under way at one moment, from the time of each one's first and last page request.
function mostSitesAtOnce(asked) {
  const visits = HOSTS.map((host) => asked.filter((request) => request.host === `${host}.localhost`).map((request) => request.at)).filter((times) => times.length)
    .map((times) => [Math.min(...times), Math.max(...times)]);
  return Math.max(...visits.map(([from]) => visits.filter(([a, b]) => a <= from && from <= b).length));
}

// One new-sites run over the hosts, from an empty state. `settings` are collector environment variables.
async function collectNew(t, origin, settings) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-concurrency-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'queue.jsonl'), HOSTS.map((host) => `${origin(host)}/\n`).join(''));
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past); // the collector waits out a queue still being written
  fs.mkdirSync(path.join(dir, 'state'));
  // results.json as the run saved it along the way: a site's shots may be in it only once the site is whole (listed in `sites`)
  const leaks = [];
  const watcher = setInterval(() => {
    try {
      const { sites, results } = JSON.parse(fs.readFileSync(path.join(dir, 'out/results.json'), 'utf8'));
      const whole = new Set(sites.map((site) => site.site));
      for (const record of results) if (!whole.has(record.site)) leaks.push(record.site);
    } catch {}
  }, 20);
  t.after(() => clearInterval(watcher));
  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, MODE: 'new', LIMIT: String(HOSTS.length), QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'),
      CAPTURE_STATE_DIR: path.join(dir, 'state'), SITE_EDITIONS: '/dev/null', PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '',
      MIN_FREE_GB: '0', ...settings },
  }).catch((error) => { if (![1, 3].includes(error.code)) throw error; });
  const read = (file) => (fs.existsSync(path.join(dir, file)) ? JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) : null);
  clearInterval(watcher);
  return { run: read('state/last-run.json'), ledger: read('state/captured-hosts.json'), leaks };
}

describe('sites captured side by side', { concurrency: 1 }, () => {
  test('up to 3 sites are open at once, each site one page at a time with its pause, and every site is kept', async (t) => {
    // Each page answers in 400 ms, so loads of different sites overlap on the clock. The pause between pages is the usual 3 s.
    const { asked, seen, origin } = await startThaiSites(t, { count: 0, delayMs: 400 });
    const { run, ledger, leaks } = await collectNew(t, origin, { SITE_CONCURRENCY: '3', COLLECTOR_PAUSE_SCALE: '1', MIN_AVAILABLE_MIB: '0', RUN_BUDGET_MIN: '10' });

    assert.equal(run.counts.captured, HOSTS.length, JSON.stringify(run.sites.map((site) => [site.host, site.outcome, site.reason])));
    assert.deepEqual(Object.keys(ledger).sort(), HOSTS.map((host) => `${host}.localhost`).sort());
    const together = mostSitesAtOnce(asked);
    assert.equal(together, 3, 'three of the four sites were not open together');
    assert.equal(run.maxInFlight, 3, 'the run record must carry the most sites it really had open');
    assert.deepEqual(leaks, [], 'a checkpoint held the shots of a site whose visit was not finished');
    assert.equal(seen.maxPerHost, 1, 'one site was asked for two pages at the same moment');
    // the pause between the end of one page's answer and the next request of the same site: the fixture's 400 ms answer time is not part of it
    for (const host of HOSTS) {
      const mine = asked.filter((request) => request.host === `${host}.localhost`);
      assert.ok(mine.length >= 3, `${host}: ${mine.length} pages asked`);
      for (let i = 1; i < mine.length; i++) assert.ok(mine[i].at - mine[i - 1].done >= 2900, `${host}: ${mine[i].at - mine[i - 1].done} ms between page ${i}'s answer and the next request`);
    }
    assert.equal(run.concurrency, 3);
    assert.ok(run.resources.peakUsedMiB > 0 && run.resources.cpus >= 1, JSON.stringify(run.resources));
  });

  test('a site waits for memory while others run: with too little available, sites go one at a time', async (t) => {
    const { asked, origin } = await startThaiSites(t, { count: 0, delayMs: 400 });
    const { run, ledger } = await collectNew(t, origin, { SITE_CONCURRENCY: '3', MIN_AVAILABLE_MIB: '99999999' });
    assert.equal(run.counts.captured, HOSTS.length);
    assert.equal(Object.keys(ledger).length, HOSTS.length);
    assert.equal(mostSitesAtOnce(asked), 1);
    assert.equal(run.maxInFlight, 1);
  });

  // Intent: the review of THUL-16, "one deadline for the day's 36 minutes": no site or page starts in the last minute of the budget.
  test('with under a minute of the budget left no site is started', async (t) => {
    const { asked, origin } = await startThaiSites(t, { count: 0 });
    const { run } = await collectNew(t, origin, { SITE_CONCURRENCY: '3', RUN_BUDGET_MIN: '0.5', MIN_AVAILABLE_MIB: '0' });
    assert.deepEqual([run.counts.captured, run.counts.selected, asked.length], [0, 0, 0]);
  });

  test('with no setting, sites are captured one at a time', async (t) => {
    const { asked, origin } = await startThaiSites(t, { count: 0, delayMs: 400 });
    const { run } = await collectNew(t, origin, {});
    assert.equal(run.counts.captured, HOSTS.length);
    assert.equal(mostSitesAtOnce(asked), 1);
    assert.equal(run.concurrency, 1);
  });
});
