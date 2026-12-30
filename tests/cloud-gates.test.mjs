// The scheduled run's gates (src/cloud-gates.mjs): when a run may go ahead, what its minutes cost, when an alert is due,
// and which sites a run gives back or puts on the Thai-connection list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ALERT_MARKER, TRIAL_ALERT_MARKER, alertDue, backfillMinutes, collectorEnv, describeCollectorRun, forgetFailedHosts, forgetFailedHostsAsBefore, unrecordedShots, minutesOfJobs, FREE_TIER_LIMIT_BYTES, TRIAL_LIMIT_BYTES, hasTrialHeadroom, seedRefreshDue, skipReason, WATCHDOG_GRACE_MINUTES, minutesSpentToday, bangkokDay } from '../src/cloud-gates.mjs';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import http from 'node:http';
import { MACHINE, WORKFLOW } from '../src/writer.mjs';
import { REPO } from './support/repo.mjs';
import './support/fast-collector.mjs';

test('a shot that could not be recorded leaves only its own page to be taken again', () => {
  const before = { 'old.test': { kinds: { home: 'h' }, addresses: { desktop: ['h'], mobile: ['h'] }, complete: true, closedBy: 'free-allowance' } };
  const after = {
    'old.test': { kinds: { home: 'h', fund: 'f', shop: 's' }, layouts: { home: 'a', fund: 'b', shop: 'c' }, addresses: { desktop: ['h', 'f', 's'], mobile: ['h', 'f', 's'] }, complete: true, closedBy: 'free-allowance' },
    'new.test': { kinds: { home: 'h' } },
    'fine.test': { kinds: { home: 'h' } },
  };
  const taken = new Map([['old.test__fund__desktop.jpg', 'f'], ['old.test__fund__mobile.jpg', 'f'], ['new.test__home__desktop.jpg', 'h']]);
  const next = forgetFailedHosts(after, before, ['old.test__fund__desktop.jpg', 'old.test__fund__mobile.jpg', 'new.test__home__desktop.jpg'], taken);
  assert.deepEqual(next['old.test'], { kinds: { home: 'h', shop: 's' }, layouts: { home: 'a', shop: 'c' }, addresses: { desktop: ['h', 's'], mobile: ['h', 's'] }, complete: false });
  assert.equal('new.test' in next, false);
  assert.deepEqual(next['fine.test'], after['fine.test']);
});

// Intent: the free +10 counts pages the library lists, and a page one of whose sizes was recorded is listed (THUL-16 review).
test('a page that lost one of its two shots stays, and one that lost every shot goes, with the address each ended on', () => {
  const entry = { kinds: { home: 'h', fund: 'f', shop: 's' }, addresses: { desktop: ['h', 'f', 's2'], mobile: ['h', 'f', 's2'] }, complete: true, closedBy: 'free-allowance' };
  const taken = new Map(['home__desktop', 'home__mobile', 'fund__desktop', 'fund__mobile', 'shop__desktop', 'shop__mobile'].map((name) => {
    const [kind] = name.split('__');
    return [`a.test__${name}.jpg`, kind === 'shop' ? 's2' : kind[0] === 'h' ? 'h' : 'f'];
  }));
  const next = forgetFailedHosts({ 'a.test': entry }, {}, ['a.test__fund__mobile.jpg', 'a.test__shop__desktop.jpg', 'a.test__shop__mobile.jpg'], taken);
  assert.deepEqual(Object.keys(next['a.test'].kinds), ['home', 'fund']);
  assert.deepEqual(next['a.test'].addresses, { desktop: ['h', 'f'], mobile: ['h', 'f'] }, 'the redirect destination went too');
  assert.equal(next['a.test'].complete, false);
});

// Intent: no page already held is taken again, and a lost page frees only what this run added (THUL-16 review).
test('a lost page keeps the address the library already held for the other size', () => {
  const before = { 'a.test': { kinds: { home: 'h' }, addresses: { desktop: ['h', 'held'], mobile: ['h'] }, complete: false } };
  const entry = { kinds: { home: 'h', promo: 'held-or-new' }, addresses: { desktop: ['h', 'held'], mobile: ['h', 'held'] }, complete: true, closedBy: 'free-allowance' };
  // the new page's mobile shot ended on an address held at desktop size only; neither of its shots was recorded
  const taken = new Map([['a.test__promo__desktop.jpg', 'new-desktop'], ['a.test__promo__mobile.jpg', 'held']]);
  const next = forgetFailedHosts({ 'a.test': { ...entry, addresses: { desktop: ['h', 'held', 'new-desktop'], mobile: ['h', 'held'] } } }, before, ['a.test__promo__desktop.jpg', 'a.test__promo__mobile.jpg'], taken);
  assert.deepEqual(next['a.test'], before['a.test'], 'the visit leaves the ledger as it was, held addresses included');
  const partial = forgetFailedHosts({ 'a.test': { kinds: { home: 'h', fund: 'f', promo: 'p' }, addresses: { desktop: ['h', 'held', 'f', 'p'], mobile: ['h', 'f', 'held'] }, complete: true } },
    { 'a.test': { kinds: { home: 'h', fund: 'f' }, addresses: { desktop: ['h', 'held', 'f'], mobile: ['h', 'f'] } } }, ['a.test__promo__desktop.jpg', 'a.test__promo__mobile.jpg'],
    new Map([['a.test__promo__desktop.jpg', 'p'], ['a.test__promo__mobile.jpg', 'held']]));
  assert.deepEqual(partial['a.test'].addresses, { desktop: ['h', 'held', 'f'], mobile: ['h', 'f'] }, 'held stays at desktop size, the mobile copy this run added goes');
});

// Intent: the free +10 counts what the library took (THUL-16 review), read from ingest's own report at the edge of the allowance.
test('what ingest left out decides which pages the free 10 gives back', () => {
  const ingest = [{ errors: [{ file: 'a.test__fund__mobile.jpg' }], skipped: [
    { file: 'a.test__fund__desktop.jpg', reason: 'shot file missing' },
    { file: 'a.test__shop__desktop.jpg', reason: 'same bytes as an already published shot' },
    { file: 'a.test__blog__desktop.jpg', reason: 'page blocked' },
  ] }];
  assert.deepEqual(unrecordedShots(ingest, false), ['a.test__fund__mobile.jpg'], 'off: only a shot ingest failed on, as before');
  const lost = unrecordedShots(ingest, true);
  assert.deepEqual(lost, ['a.test__fund__mobile.jpg', 'a.test__fund__desktop.jpg', 'a.test__shop__desktop.jpg']);
  const taken = new Map([['a.test__fund__desktop.jpg', 'f'], ['a.test__fund__mobile.jpg', 'f'], ['a.test__shop__desktop.jpg', 's'], ['a.test__shop__mobile.jpg', 's'], ['a.test__blog__desktop.jpg', 'b']]);
  const before = { 'a.test': { kinds: { home: 'h' }, addresses: { desktop: ['h'], mobile: ['h'] }, complete: false } };
  const after = { 'a.test': { kinds: { home: 'h', fund: 'f', shop: 's', blog: 'b' }, addresses: { desktop: ['h', 'f', 's', 'b'], mobile: ['h', 'f', 's'] }, complete: true, closedBy: 'free-allowance' } };
  const next = forgetFailedHosts(after, before, lost, taken)['a.test'];
  // fund lost both sizes (error and missing file): given back. shop's desktop was not taken but its mobile was: it stays. blog was never lost.
  assert.deepEqual(Object.keys(next.kinds), ['home', 'shop', 'blog']);
  assert.deepEqual(next.addresses, { desktop: ['h', 's', 'b'], mobile: ['h', 's'] });
  assert.equal(next.complete, false, 'a site that gave a page back is open for the next round');
});

test('with deepening off a lost shot puts the host back as before', () => {
  const before = { 'old.test': { kinds: { home: 'h' }, complete: true } };
  const after = { 'old.test': { kinds: { home: 'h', fund: 'f' } }, 'new.test': { kinds: { home: 'h' } }, 'fine.test': { kinds: { home: 'h' } } };
  const next = forgetFailedHostsAsBefore(after, before, ['old.test__fund__mobile.jpg', 'new.test__home__desktop.jpg']);
  assert.deepEqual(next, { 'old.test': before['old.test'], 'fine.test': { kinds: { home: 'h' } } });
});

test('a site that lost no page keeps its closed state', () => {
  const entry = { kinds: { home: 'h', fund: 'f' }, complete: true, closedBy: 'free-allowance' };
  const taken = new Map([['a.test__fund__desktop.jpg', 'f'], ['a.test__fund__mobile.jpg', 'f']]);
  assert.deepEqual(forgetFailedHosts({ 'a.test': entry }, {}, ['a.test__fund__mobile.jpg'], taken), { 'a.test': entry });
});

test('a run is skipped after a publish within 18 hours and at the cost limits, which a person cannot force past', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  const pointer = { publishedAt: '2026-01-09T19:00:00Z' };
  const ask = (changes) => skipReason({ pointer, minutes: 0, bucketBytes: 0, now, writer: WORKFLOW, ...changes });
  assert.match(ask({}), /17\.0 hours ago/);
  assert.equal(ask({ force: true }), null);
  assert.equal(ask({ pointer: { publishedAt: '2026-01-09T17:00:00Z' } }), null);
  assert.match(ask({ force: true, minutes: 1600 }), /1600 workflow minutes/);
  assert.equal(ask({ force: true, minutes: null }), null);
  assert.equal(ask({ force: true, bucketBytes: FREE_TIER_LIMIT_BYTES - 1 }), null);
  assert.match(ask({ force: true, bucketBytes: FREE_TIER_LIMIT_BYTES }), /bucket holds/);
  assert.match(ask({ force: true, writer: MACHINE }), /writer is machine/);
  assert.match(ask({ force: true, bucketBytes: TRIAL_LIMIT_BYTES, limitBytes: TRIAL_LIMIT_BYTES }), /bucket holds/);
  // a trial is granted only with room for twice its share
  assert.equal(hasTrialHeadroom(FREE_TIER_LIMIT_BYTES - TRIAL_LIMIT_BYTES), true);
  assert.equal(hasTrialHeadroom(FREE_TIER_LIMIT_BYTES - TRIAL_LIMIT_BYTES + 1), false);
  assert.match(ask({ pointer: null, force: true }), /handed over/);
});

test('each job attempt counts its minutes rounded up, running ones so far', () => {
  const job = (id, from, to, status = 'completed') => ({ run_id: id, run_attempt: 1, status, started_at: `2026-01-01T${from}Z`, completed_at: status === 'completed' ? `2026-01-01T${to}Z` : null });
  const jobs = [job(1, '00:00:00', '00:30:01'), job(2, '01:00:00', '01:00:20'), job(3, '02:00:00', null, 'in_progress')];
  const now = new Date('2026-01-01T02:04:30Z');
  assert.equal(minutesOfJobs(jobs, { now }), 37);
  assert.equal(minutesOfJobs(jobs, { currentRunId: 3, now }), 32);
  // a skipped job, and one still waiting for a runner, are not billed
  const unbilled = [{ ...job(5, '00:00:00', '00:00:00'), conclusion: 'skipped' }, job(6, '00:00:00', null, 'queued')];
  assert.equal(minutesOfJobs([...jobs, ...unbilled], { now }), 37);
  // a second attempt of run 2 is under way: its first attempt was billed
  const attempts = [...jobs, job(2, '00:00:00', '00:03:00'), { ...job(2, '02:00:00', null, 'in_progress'), run_attempt: 2 }];
  assert.equal(minutesOfJobs(attempts, { currentRunId: 2, currentAttempt: 2, now }), 31 + 1 + 3 + 5);
  // last month's job of a run re-run this month: only the attempt that ran this month is billed to it
  const rerun = [{ ...job(4, '00:00:00', '00:09:00'), started_at: '2025-12-31T23:00:00Z', completed_at: '2025-12-31T23:09:00Z' },
    { ...job(4, '01:00:00', '01:04:00'), run_attempt: 2 }];
  assert.equal(minutesOfJobs(rerun, { now, since: new Date('2026-01-01T00:00:00Z') }), 4);
});

test('new sites are searched once per week, from Monday in Bangkok', () => {
  // 2026-01-05 is a Monday; 17:00 UTC on Sunday the 4th is Monday 00:00 in Bangkok.
  const monday = new Date('2026-01-04T23:00:00Z');
  assert.equal(seedRefreshDue('2026-01-04T16:59:00Z', monday), true);
  assert.equal(seedRefreshDue('2026-01-04T17:30:00Z', monday), false);
  assert.equal(seedRefreshDue('2026-01-04T17:30:00Z', new Date('2026-01-10T12:00:00Z')), false);
  assert.equal(seedRefreshDue(null, monday), true);
});

test('the alert is raised after 48 quiet hours, once a day', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  const publishedAt = '2026-01-08T11:00:00Z';
  assert.equal(alertDue({ publishedAt: '2026-01-08T13:00:00Z', comments: [], now }), false);
  assert.equal(alertDue({ publishedAt, comments: [], now }), true);
  assert.equal(alertDue({ publishedAt, comments: [{ body: `${ALERT_MARKER}\nquiet`, created_at: '2026-01-10T01:00:00Z' }], now }), false);
  assert.equal(alertDue({ publishedAt, comments: [{ body: `${TRIAL_ALERT_MARKER}\ntrial`, created_at: '2026-01-10T01:00:00Z' }], now }), true);
  assert.equal(alertDue({ publishedAt, comments: [{ body: 'an ordinary comment', created_at: '2026-01-10T01:00:00Z' }], now }), true);
});

test('a site that refuses the runner goes on the Thai-connection list, not into quarantine', async (t) => {
  const server = http.createServer((req, res) => {
    res.writeHead(req.url === '/robots.txt' ? 404 : 403);
    res.end('<title>Forbidden</title>');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-collect-'));
  t.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(work, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(work, 'seed'));
  fs.writeFileSync(path.join(work, 'seed/queue.jsonl'), `http://127.0.0.1:${server.address().port}/\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(work, 'seed/queue.jsonl'), past, past); // the collector waits out a queue still being written
  const settings = collectorEnv({ repo: REPO, work, out: path.join(work, 'captures'), mode: 'new', limit: 1, watchdogMin: 5 });

  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], { env: { ...process.env, ...settings, SITE_EDITIONS: '/dev/null', MIN_FREE_GB: '0' } })
    .catch((error) => { if (error.code !== 1) throw error; });

  assert.match(fs.readFileSync(path.join(work, 'state/needs-thai-connection.txt'), 'utf8'), /^127\.0\.0\.1 # .*denied/m);
  assert.equal(fs.existsSync(path.join(work, 'state/quarantine.txt')), false);
});

// Intent: THUL-12 part deepen-sites: the day's 36 minutes of capture are the same, and what the new sites leave adds pages.
test('the minutes the new sites leave out of the day\'s 36 go to adding pages, and under 4 are not worth a browser', () => {
  assert.equal(backfillMinutes(10), 26);
  assert.equal(backfillMinutes(10.9), 25);
  assert.equal(backfillMinutes(32), 4);
  assert.equal(backfillMinutes(32.5), 0);
  assert.equal(backfillMinutes(40), 0);
  assert.equal(backfillMinutes(5, 20), 15);
});

// Intent: the review of THUL-16, "one deadline for the day's 36 minutes": a slot that took its share and saved nothing still counts.
test('the minutes marked for today come off the day, and another Bangkok day starts again', () => {
  const now = new Date('2026-12-26T08:00:00Z'); // 15:00 on the 26th in Bangkok
  assert.equal(bangkokDay(now), '2026-12-26');
  assert.equal(minutesSpentToday({ day: '2026-12-26', minutes: 25.5 }, now), 25.5);
  assert.equal(minutesSpentToday(null, now), 0);
  assert.equal(minutesSpentToday({ day: '2026-12-25', minutes: 36 }, now), 0, 'yesterday');
  // a slot that began at 23:50 Bangkok on the 25th was marked with the 25th; the next at 00:10 is a new day
  assert.equal(minutesSpentToday({ day: '2026-12-25', minutes: 36 }, new Date('2026-12-25T17:10:00Z')), 0);
  assert.equal(bangkokDay(new Date('2026-12-25T16:50:00Z')), '2026-12-25');
});

test('the collector gets the run budget and a hard stop that comes after it', () => {
  const settings = collectorEnv({ repo: REPO, work: '/w', out: '/w/o', mode: 'new', limit: 12, deadlineAt: 1_000_000, watchdogMin: 20 + WATCHDOG_GRACE_MINUTES });
  assert.deepEqual([settings.RUN_DEADLINE_AT, settings.WATCHDOG_AT, settings.WATCHDOG_MIN], ['1000000', String(1_000_000 + WATCHDOG_GRACE_MINUTES * 60_000), String(20 + WATCHDOG_GRACE_MINUTES)]);
  assert.deepEqual([settings.DEEPEN, collectorEnv({ repo: REPO, work: '/w', out: '/w/o', mode: 'backfill', limit: 5, watchdogMin: 10, deepen: true }).DEEPEN], ['off', 'on']);
  assert.equal('RUN_DEADLINE_AT' in collectorEnv({ repo: REPO, work: '/w', out: '/w/o', mode: 'new', limit: 12, watchdogMin: 40 }), false);
});

test('the collector gets the number of sites to capture at once', () => {
  const settings = (concurrency) => collectorEnv({ repo: REPO, work: '/w', out: '/w/o', mode: 'backfill', limit: 50, watchdogMin: 20, concurrency });
  assert.equal(settings(3).SITE_CONCURRENCY, '3');
  assert.equal(settings(undefined).SITE_CONCURRENCY, '1');
});

test('a collector run is told in one line: pages added, sites, and what the machine was asked for', () => {
  const run = {
    mode: 'backfill', concurrency: 3, maxInFlight: 2, counts: { selected: 4 },
    resources: { cpus: 2, totalMiB: 7600, peakUsedMiB: 3100, minAvailableMiB: 4300, peakCpuPercent: 100, peakLoad1: 3.2 },
    sites: [{ captured: { a: 'u', b: 'v' } }, { captured: {} }, { captured: { c: 'w' } }],
  };
  assert.equal(describeCollectorRun(run), 'backfill: 3 pages from 2 of 4 sites; 2 sites at once at most (asked for 3) on 2 CPUs and 7600 MiB: peak memory in use 3100 MiB (least available 4300), peak CPU 100%, peak load 3.2');
  assert.match(describeCollectorRun({ ...run, resources: undefined }), /^backfill: 3 pages from 2 of 4 sites$/);
});
