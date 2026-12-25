// Intent: the approved plan THUL-12 part deepen-sites, "capture up to 3 different sites at once, still 3 s between pages of
// one site", run on a real browser against stand-in Thai sites. If the machine cannot hold three, one site at a time.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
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
  }).catch((error) => { if (![1, 2, 3].includes(error.code)) throw error; });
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

  // Intent: the review of THUL-16, "the clock starts before setup": an end the caller sets in epoch milliseconds is the end of the
  // whole run, so a run whose end is under 200 seconds away starts no site however long its setup took.
  test('with the end of the run under 200 seconds away no site is started', async (t) => {
    const { asked, origin } = await startThaiSites(t, { count: 0 });
    const { run } = await collectNew(t, origin, { SITE_CONCURRENCY: '3', RUN_DEADLINE_AT: String(Date.now() + 150_000), MIN_AVAILABLE_MIB: '0' });
    assert.deepEqual([run.counts.captured, run.counts.selected, asked.length], [0, 0, 0]);
  });

  // Intent: the review of THUL-16, "no change to the live library before consent": with deepening off and no end given, a run takes
  // sites until its watchdog, as before, so one that starts late in a short round is still captured.
  test('without deepening or an end from the caller, sites start until the watchdog', async (t) => {
    const { origin } = await startThaiSites(t, { count: 0 });
    const { run } = await collectNew(t, origin, { WATCHDOG_MIN: '2', MIN_AVAILABLE_MIB: '0' });
    assert.equal(run.counts.captured, HOSTS.length);
  });

  // Intent: the review of THUL-16, "one end for the whole run": work still going at the absolute stop time is ended there, and the
  // sites finished by then are kept, whole.
  test('a run still working at its absolute stop time ends there and keeps the sites it finished', async (t) => {
    const { origin } = await startThaiSites(t, { count: 0, delayMs: 2500 });
    const startedAt = Date.now();
    const { run, ledger } = await collectNew(t, origin, { MIN_AVAILABLE_MIB: '0', WATCHDOG_AT: String(startedAt + 30_000) });
    assert.ok(Date.now() - startedAt < 55_000, 'the run went on past its stop time');
    assert.match(String(run.reason ?? run.stopReason ?? run.status), /watchdog/);
    assert.ok(Object.keys(ledger).length < HOSTS.length, 'the run was not cut');
  });

  // Intent: the review of THUL-16, failure isolation: one site that refuses must not cost the others their capture.
  test('a site that refuses does not stop the sites captured beside it', async (t) => {
    const { origin } = await startThaiSites(t, { count: 0, refuseHosts: ['bravo'] });
    const { run, ledger } = await collectNew(t, origin, { SITE_CONCURRENCY: '3', MIN_AVAILABLE_MIB: '0' });
    assert.equal(run.counts.captured, HOSTS.length - 1);
    assert.deepEqual(Object.keys(ledger).sort(), ['alfa.localhost', 'delta.localhost', 'echo.localhost']);
  });

  // Intent: the review of THUL-16, "freeze checkpoint writes during forced teardown": a run stopped mid-visit leaves no half visit,
  // admits no site that was waiting for memory, and writes no strike or quarantine for the failure the stop itself causes.
  test('a run stopped in the middle of a visit writes nothing of it, starts no waiting site and lets go of the lock last', async (t) => {
    const { asked, origin } = await startThaiSites(t, { count: 0, delayMs: 1500 });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-stop-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${origin('alfa')}/\n${origin('bravo')}/\n`);
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past);
    fs.mkdirSync(path.join(dir, 'state'));
    // two workers; with the memory floor out of reach the second site waits for the first to end
    const child = spawn(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
      env: { ...process.env, MODE: 'new', LIMIT: '2', SITE_CONCURRENCY: '2', MIN_AVAILABLE_MIB: '99999999', QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'), CAPTURE_STATE_DIR: path.join(dir, 'state'),
        SITE_EDITIONS: '/dev/null', PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0' },
      stdio: 'ignore',
    });
    const exited = new Promise((done) => child.on('exit', done));
    const deadline = Date.now() + 60_000;
    while (!asked.some((request) => request.host === 'alfa.localhost') && Date.now() < deadline) await new Promise((done) => setTimeout(done, 50));
    assert.ok(asked.some((request) => request.host === 'alfa.localhost'), 'the visit never started');
    child.kill('SIGTERM');
    await exited;
    assert.equal(asked.some((request) => request.host === 'bravo.localhost'), false, 'a site that was waiting started after the stop');
    const results = path.join(dir, 'out/results.json');
    const saved = fs.existsSync(results) ? JSON.parse(fs.readFileSync(results, 'utf8')) : { sites: [], results: [] };
    assert.deepEqual([saved.sites.length, saved.results.length], [0, 0], 'half a visit reached results.json');
    assert.equal(fs.existsSync(path.join(dir, 'state/captured-hosts.json')), false, 'a site not finished is in the ledger');
    assert.equal(fs.existsSync(path.join(dir, 'state/capture-batch.lock')), false, 'the lock was not let go');
    assert.equal(fs.existsSync(path.join(dir, 'state/hard-fails.json')), false, 'the stop was counted as a strike against the site');
    const quarantine = path.join(dir, 'state/quarantine.txt');
    assert.ok(!fs.existsSync(quarantine) || !/localhost/.test(fs.readFileSync(quarantine, 'utf8').replace(/^#.*$/gm, '')), 'a site was quarantined by the stop');
  });

  test('with no setting, sites are captured one at a time', async (t) => {
    const { asked, origin } = await startThaiSites(t, { count: 0, delayMs: 400 });
    const { run } = await collectNew(t, origin, {});
    assert.equal(run.counts.captured, HOSTS.length);
    assert.equal(mostSitesAtOnce(asked), 1);
    assert.equal(run.concurrency, 1);
  });
});
