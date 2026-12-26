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
    assert.deepEqual([run.counts.captured, asked.length], [0, 0]);
  });

  // Intent: the review of THUL-16, "the clock starts before setup": an end the caller sets in epoch milliseconds is the end of the
  // whole run, so a run whose end is under 200 seconds away starts no site however long its setup took.
  test('with the end of the run under 200 seconds away no site is started', async (t) => {
    const { asked, origin } = await startThaiSites(t, { count: 0 });
    const { run } = await collectNew(t, origin, { SITE_CONCURRENCY: '3', RUN_DEADLINE_AT: String(Date.now() + 150_000), MIN_AVAILABLE_MIB: '0' });
    assert.deepEqual([run.counts.captured, asked.length], [0, 0]);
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
    const { origin } = await startThaiSites(t, { count: 0, hangHosts: ['bravo'] });
    const startedAt = Date.now();
    const { run, ledger } = await collectNew(t, origin, { SITE_CONCURRENCY: '3', MIN_AVAILABLE_MIB: '0', WATCHDOG_AT: String(startedAt + 25_000) });
    assert.ok(Date.now() - startedAt < 50_000, 'the run went on past its stop time');
    assert.match(String(run.reason ?? run.stopReason ?? run.status), /watchdog/);
    assert.deepEqual(Object.keys(ledger).sort(), ['alfa.localhost', 'delta.localhost', 'echo.localhost'], 'the finished sites stay, the hung one is not recorded');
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

  // Intent: the review of THUL-16, "freeze checkpoint writes during forced teardown": while the browser is closing, a worker that wakes
  // from the memory wait starts no site, the visit that ends writes nothing, and the lock stays until the close is over.
  // The browser is a stand-in for Playwright, loaded through PLAYWRIGHT_DIR, that holds close() until the test lets it go.
  test('a worker that wakes while the browser is closing starts no site and writes nothing, and the lock is held until the close ends', async (t) => {
    const { asked, origin } = await startThaiSites(t, { count: 0, delayMs: 100 });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-closing-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const standIn = path.join(dir, 'playwright-stand-in');
    const closeStarted = path.join(dir, 'close-started');
    const closeMayEnd = path.join(dir, 'close-may-end');
    fs.mkdirSync(path.join(standIn, 'node_modules/playwright'), { recursive: true });
    fs.writeFileSync(path.join(standIn, 'package.json'), '{}');
    fs.writeFileSync(path.join(standIn, 'node_modules/playwright/package.json'), JSON.stringify({ name: 'playwright', version: '0.0.0-stand-in', main: 'index.js' }));
    fs.writeFileSync(path.join(standIn, 'node_modules/playwright/index.js'), `
      const fs = require('node:fs');
      const real = require(${JSON.stringify(path.join(REPO, 'node_modules/playwright'))});
      exports.chromium = { launch: async (options) => {
        const browser = await real.chromium.launch(options);
        const close = browser.close.bind(browser);
        browser.close = async () => {
          fs.writeFileSync(${JSON.stringify(closeStarted)}, '1');
          while (!fs.existsSync(${JSON.stringify(closeMayEnd)})) await new Promise((done) => setTimeout(done, 20));
          return close();
        };
        return browser;
      } };`);
    fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${origin('alfa')}/\n${origin('bravo')}/\n`);
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past);
    fs.mkdirSync(path.join(dir, 'state'));
    const child = spawn(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
      env: { ...process.env, MODE: 'new', LIMIT: '2', SITE_CONCURRENCY: '2', MIN_AVAILABLE_MIB: '99999999', QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'), CAPTURE_STATE_DIR: path.join(dir, 'state'),
        SITE_EDITIONS: '/dev/null', PLAYWRIGHT_DIR: standIn, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { log += chunk; });
    const exited = new Promise((done) => child.on('exit', done));
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    const until = async (what, ready) => { const limit = Date.now() + 60_000; while (!ready() && Date.now() < limit) await wait(50); assert.ok(ready(), what); };
    await until('the first visit never started', () => asked.some((request) => request.host === 'alfa.localhost'));
    child.kill('SIGTERM');
    await until('the browser was never asked to close', () => fs.existsSync(closeStarted));
    // the close is held, so the visit under way ends by itself and the waiting worker wakes; give both time to show what they do
    await wait(4000);
    const lockFile = path.join(dir, 'state/capture-batch.lock');
    const stillRunning = child.exitCode === null;
    const wrote = ['captured-hosts.json', 'hard-fails.json'].filter((name) => fs.existsSync(path.join(dir, 'state', name)));
    const results = path.join(dir, 'out/results.json');
    const saved = fs.existsSync(results) ? JSON.parse(fs.readFileSync(results, 'utf8')) : { sites: [], results: [] };
    const lockHeld = fs.existsSync(lockFile);
    const bravoStarted = asked.some((request) => request.host === 'bravo.localhost') || /== bravo/.test(log);
    fs.writeFileSync(closeMayEnd, '1');
    await exited;
    assert.ok(stillRunning, 'the run ended before the close did');
    assert.equal(lockHeld, true, 'the lock was let go while the browser was still closing');
    assert.equal(bravoStarted, false, 'a worker that woke while the browser closed started a site');
    assert.deepEqual(wrote, [], 'state was written while the browser closed');
    assert.deepEqual([saved.sites.length, saved.results.length], [0, 0], 'a visit that ended while the browser closed was saved');
  });

  // Intent: the review of THUL-16, "one end for the whole run, from the wait for the lock": a run that waits for a lock another
  // run holds ends at the stop time it was given, not after the wait.
  test('a run waiting for the lock ends at its stop time', async (t) => {
    const { origin } = await startThaiSites(t, { count: 0 });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-lockwait-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${origin('alfa')}/\n`);
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past);
    fs.mkdirSync(path.join(dir, 'state'));
    fs.writeFileSync(path.join(dir, 'state/capture-batch.lock'), JSON.stringify({ pid: process.pid, runId: 'holder' }));
    const startedAt = Date.now();
    await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
      env: { ...process.env, MODE: 'new', LIMIT: '1', LOCK_WAIT_MIN: '10', WATCHDOG_AT: String(startedAt + 4000), QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'),
        CAPTURE_STATE_DIR: path.join(dir, 'state'), SITE_EDITIONS: '/dev/null', PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0' },
    }).catch((error) => { if (![1, 2, 3].includes(error.code)) throw error; });
    assert.ok(Date.now() - startedAt < 20_000, 'the run went on waiting for the lock past its stop time');
    assert.ok(fs.existsSync(path.join(dir, 'state/capture-batch.lock')), 'the run let go of a lock it never held');
    const last = JSON.parse(fs.readFileSync(path.join(dir, 'state/last-run.json'), 'utf8'));
    assert.match(String(last.stopReason), /watchdog/);
  });

  // Intent: the review of THUL-16, "keep the old timing until deepening is agreed", seen through the collector's own calls: a stand-in
  // for Playwright (loaded through PLAYWRIGHT_DIR) opens each context 1.5 s late and notes when each 80 to 90 second timer, the page time
  // limit, is set. Without deepening it is set once the context is open; with it, as the context starts to open.
  const pageLimitsSeen = async (t, settings) => {
    const { origin } = await startThaiSites(t, { count: 0 });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-limit-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const standIn = path.join(dir, 'playwright-stand-in');
    const log = path.join(dir, 'timers.log');
    const launches = path.join(dir, 'launches.log');
    fs.mkdirSync(path.join(standIn, 'node_modules/playwright'), { recursive: true });
    fs.writeFileSync(path.join(standIn, 'package.json'), '{}');
    fs.writeFileSync(path.join(standIn, 'node_modules/playwright/package.json'), JSON.stringify({ name: 'playwright', version: '0.0.0-stand-in', main: 'index.js' }));
    fs.writeFileSync(path.join(standIn, 'node_modules/playwright/index.js'), `
      const fs = require('node:fs');
      const real = require(${JSON.stringify(path.join(REPO, 'node_modules/playwright'))});
      const setTimer = global.setTimeout;
      global.setTimeout = (fn, ms, ...rest) => { if (ms >= 80000 && ms <= 90000) fs.appendFileSync(${JSON.stringify(log)}, 'T\\n'); return setTimer(fn, ms, ...rest); };
      exports.chromium = { launch: async (options) => {
        fs.appendFileSync(${JSON.stringify(launches)}, '1\\n');
        const browser = await real.chromium.launch(options);
        const open = browser.newContext.bind(browser);
        browser.newContext = async (...args) => {
          fs.appendFileSync(${JSON.stringify(log)}, 'S\\n');
          await new Promise((done) => setTimer(done, 1500));
          const context = await open(...args);
          fs.appendFileSync(${JSON.stringify(log)}, 'O\\n');
          return context;
        };
        return browser;
      } };`);
    fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${origin('alfa')}/\n`);
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past);
    fs.mkdirSync(path.join(dir, 'state'));
    await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
      env: { ...process.env, MODE: 'new', LIMIT: '1', MIN_AVAILABLE_MIB: '0', QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'), CAPTURE_STATE_DIR: path.join(dir, 'state'),
        SITE_EDITIONS: '/dev/null', PLAYWRIGHT_DIR: standIn, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0', ...settings },
    }).catch((error) => { if (![1, 2, 3].includes(error.code)) throw error; });
    const lines = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : []);
    const events = lines(log);
    // the event just before each 80 to 90 second timer: the context opening (S) or the context opened (O)
    return { before: events.flatMap((event, i) => (event === 'T' ? [events[i - 1]] : [])), launches: lines(launches).length };
  };

  test('without deepening a capture is given no time limit, so its 90 seconds count from the open context', async (t) => {
    const { before } = await pageLimitsSeen(t, {});
    assert.ok(before.length > 0 && before.every((event) => event === 'O'), `the limit's timer was set after: ${before.join(', ')}`);
  });

  test('with deepening each capture is given the time left, and the whole capture counts from before its context opens', async (t) => {
    const { before } = await pageLimitsSeen(t, { DEEPEN: 'on', RUN_DEADLINE_AT: String(Date.now() + 15 * 60_000), WATCHDOG_AT: String(Date.now() + 16 * 60_000) });
    assert.ok(before.length > 0 && before.every((event) => event === 'S'), `the limit's timer was set after: ${before.join(', ')}`);
  });

  test('a run whose end came while it waited starts no browser', async (t) => {
    const { launches } = await pageLimitsSeen(t, { DEEPEN: 'on', RUN_DEADLINE_AT: String(Date.now() + 100_000), WATCHDOG_AT: String(Date.now() + 160_000) });
    assert.equal(launches, 0);
  });

  test('with no setting, sites are captured one at a time', async (t) => {
    const { asked, origin } = await startThaiSites(t, { count: 0, delayMs: 400 });
    const { run } = await collectNew(t, origin, {});
    assert.equal(run.counts.captured, HOSTS.length);
    assert.equal(mostSitesAtOnce(asked), 1);
    assert.equal(run.concurrency, 1);
  });
});
