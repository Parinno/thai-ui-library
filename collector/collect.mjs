// Daily capture collector, run by launchd with no bot or model in the loop.
// Hard cap 50 sites, refuses to start under MIN_FREE_GB, checks disk again before every site,
// one run at a time (capture-batch.lock, a name src/after-collector.mjs waits on too), host ledger, same-day skip, 3-strike quarantine.
// Two modes, run as two separate jobs: MODE=new takes hosts from the queue that are not in the ledger yet;
// MODE=backfill revisits ledger hosts that are not complete and captures only pages they do not have.
// Either way a visit takes the home page, one page per page kind, the empty pages (not found, empty cart), then pages with
// a new layout: at most 10 a visit and 30 a site, on desktop and mobile. A site stays open for later backfills until it has
// 30 pages, no new layout or no link left. SITE_CONCURRENCY sites are captured at once.
// Keeps a run record per run (runs/<runId>.json) with heartbeat, status, exit code and counts,
// last-run.json / last-success.json, a whole-run watchdog, bounded retries for transient errors only,
// and immediate quarantine for sites that deny us. Never retries around a denial.
//
// Status → exit code: success 0 · failure 1 · partial 2 · empty 3 · lock_contention 4
//
// Env (production sets all of these explicitly in the plist):
//   CAPTURE_OUT        output dir (default: ~/thai-ui-library-data/captures/YYYY-MM-DD Bangkok)
//   CAPTURE_STATE_DIR  lock, ledger, fail counts, run records (default: ~/thai-ui-library-data/state)
//   QUEUE_FILE         seed queue, read as one stable snapshot (default: <repo>/data/seed/queue.jsonl)
//   BLOCKLIST          read-only skip lists, colon-separated (default: <repo>/data/blocklist.txt)
//   SITE_EDITIONS      sites to capture from another address (default: <repo>/data/site-editions.tsv)
//   QUARANTINE         quarantine list this collector appends to (default: <state>/quarantine.txt)
//   RELEASED_HOSTS     hosts to take off that list at the start of a run (default: <repo>/data/released-hosts.txt)
//   MODE               new | backfill (required)
//   SITE_CONCURRENCY   sites captured at the same time, 1 to 3 (default 1)
//   MIN_AVAILABLE_MIB  with others in flight, a site starts only while this much memory is available (default 1200)
//   LIMIT              max sites this run (default 15, clamped to 1..50)
//   LOCK_WAIT_MIN      how long to wait for another run to finish before giving up (default: backfill 240, new 0)
//   LOCK_POLL_SEC      seconds between lock checks while waiting (default 60)
//   MIN_FREE_GB        free disk floor at start and before each site (default 20)
//   WATCHDOG_MIN       whole-run time limit in minutes, counted from when the lock is taken (default 270)
//   PUBLIC_DNS         servers asked whose fault a site's silence is, comma-separated (default 1.1.1.1,8.8.8.8)
//   PLAYWRIGHT_DIR     folder with node_modules/playwright (default: ~/thai-ui-library-data/tooling)
//   COLLECTOR_VERSION  deployed commit, copied into each run record
//   COLLECTOR_PAUSE_SCALE  share of each pause the collector takes, 0 to 1 (default 1); tests only, see tests/support/fast-collector.mjs
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DELAY_MS, pause, sleep, robotsAllows, capture, PAGE_TIME_LIMIT_MS, isBlocked, classifyBlock, blockReason, pickPages, addressKey } from './page-capture.mjs';
import { cartLink, createMenuWords, createPageChooser, pageName, sitemapUrls } from './page-chooser.mjs';
import { FREE_EXTRA_PAGES, PAGES_PER_SITE, entryAfterCapture, pagesToAdd, migrateLedger, readResultsFile, reopenCappedSites } from './ledger.mjs';
import { selectSites } from './select-sites.mjs';
import { ownSideFault } from './own-side-fault.mjs';
import { findSiteAddress, findThaiAddress, isThaiPage, isThaiSite } from './site-address.mjs';
import { readReleases, releaseHosts } from './released-hosts.mjs';
import { loadSiteEditions } from '../src/site-editions.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(os.homedir(), 'thai-ui-library-data');

const MAX_SITES_PER_RUN = 50;
const HARD_FAILS_BEFORE_QUARANTINE = 3;
const TRANSIENT_RETRIES = 2; // so at most 3 attempts at a desktop home
// Pauses before the 1st and 2nd retry of a transient error.
const RETRY_BACKOFF_MS = [pause(10_000), pause(30_000)];
const DEFAULT_LIMIT = 15;
const SITE_BUDGET_MS = 25 * 60_000; // a visit is about 20 page captures; see collector/README.md for the timings behind this
const PAGES_PER_VISIT = 10;
const PAGES_WITHOUT_NEW_LAYOUT = 12;
const REFUSALS_IN_A_ROW = 3;
// Past the site's share of the run's time, a visit opens no more pages beyond the page kinds and empty pages. A new site's
// first visit also stops at this, so the day's new sites still fit in their run.
const NEW_SITE_EXTRA_PAGES_MS = 3 * 60_000;
const RUN_END_MARGIN_MS = 90_000;
// Sites captured at once. 3 was 2.4 times faster than 1 on a Mac with 2.0 GB at its peak; a runner is measured with `resources` in the run record.
const MAX_CONCURRENCY = 3;
const CONCURRENCY = Math.min(MAX_CONCURRENCY, Math.max(1, parseInt(process.env.SITE_CONCURRENCY || '1', 10) || 1));
// With others in flight, a site waits to start while less memory than this is available.
const MIN_AVAILABLE_MIB = Number(process.env.MIN_AVAILABLE_MIB || 1200);
const NOT_FOUND_PATH = '/this-page-does-not-exist';
const HEARTBEAT_MS = 30_000;
const EXIT_CODE = { success: 0, failure: 1, partial: 2, empty: 3, lock_contention: 4 };

function bangkokParts(d = new Date()) {
  const b = new Date(d.getTime() + 7 * 3600 * 1000);
  const z = (n) => String(n).padStart(2, '0');
  return { date: `${b.getUTCFullYear()}-${z(b.getUTCMonth() + 1)}-${z(b.getUTCDate())}`, time: `${z(b.getUTCHours())}${z(b.getUTCMinutes())}${z(b.getUTCSeconds())}` };
}

const NOW = bangkokParts();
const TODAY = NOW.date;
const RUN_ID = `${TODAY.replaceAll('-', '')}T${NOW.time}+0700-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
const OUT = process.env.CAPTURE_OUT || path.join(DATA_ROOT, 'captures', TODAY);
const SHOTS = path.join(OUT, 'shots');
const RESULTS_FILE = path.join(OUT, 'results.json');
const STATE_DIR = process.env.CAPTURE_STATE_DIR || path.join(DATA_ROOT, 'state');
const LOCK_FILE = path.join(STATE_DIR, 'capture-batch.lock');
const LEDGER_FILE = path.join(STATE_DIR, 'captured-hosts.json');
const FAILS_FILE = path.join(STATE_DIR, 'hard-fails.json');
const RUNS_DIR = path.join(STATE_DIR, 'runs');
const RUN_FILE = path.join(RUNS_DIR, `${RUN_ID}.json`);
const RUN_LOG = path.join(RUNS_DIR, `${RUN_ID}.log`);
const LAST_RUN_FILE = path.join(STATE_DIR, 'last-run.json');
const LAST_SUCCESS_FILE = path.join(STATE_DIR, 'last-success.json');
const QUEUE_FILE = process.env.QUEUE_FILE || path.join(REPO_ROOT, 'data/seed/queue.jsonl');
const BLOCKLIST_FILES = (process.env.BLOCKLIST || path.join(REPO_ROOT, 'data/blocklist.txt')).split(':').filter(Boolean);
const EDITIONS_FILE = process.env.SITE_EDITIONS || path.join(REPO_ROOT, 'data/site-editions.tsv');
const QUARANTINE_FILE = process.env.QUARANTINE || path.join(STATE_DIR, 'quarantine.txt');
const RELEASED_FILE = process.env.RELEASED_HOSTS || path.join(REPO_ROOT, 'data/released-hosts.txt');
const MODE = process.env.MODE;
const REQUESTED_LIMIT = parseInt(process.env.LIMIT || String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT;
const LIMIT = Math.min(MAX_SITES_PER_RUN, Math.max(1, REQUESTED_LIMIT));
const MIN_FREE_GB = Number(process.env.MIN_FREE_GB || 20);
const WATCHDOG_MS = Number(process.env.WATCHDOG_MIN || 270) * 60_000;
// When the caller keeps a time budget, no page or site starts after it; the watchdog, a few minutes later, only catches a hang.
// The clock starts when the program does, not after the lock, the queue and the browser are ready, so the budget is the whole run.
// A caller that runs several phases under one day's budget gives the absolute end instead (RUN_DEADLINE_AT, WATCHDOG_AT, epoch ms).
const PROGRAM_STARTED_AT = Date.now();
const DEADLINE_AT = Number(process.env.RUN_DEADLINE_AT) || (process.env.RUN_BUDGET_MIN ? PROGRAM_STARTED_AT + Number(process.env.RUN_BUDGET_MIN) * 60_000 : null);
const WATCHDOG_AT = Number(process.env.WATCHDOG_AT) || null;
// a page and its pause take about this long, so none is opened with less than this left
const PAGE_RESERVE_MS = 200_000; // two captures of 90 s and their pauses
// A capture's own limit never runs past the end: opening its context and closing it are paid out of the same limit.
// Without deepening no limit is given, so a capture keeps the timing it had before.
const limitBefore = (end) => !DEEPEN ? undefined : Math.min(PAGE_TIME_LIMIT_MS, Math.max(1000, end - Date.now()));
const CAPTURE_NEED_MS = 120_000; // one capture of 90 s, the context it opens, and up to 10 s to close it
// Adding pages to sites already held (reopening, the free 10 pages, no share of the run's time) runs only when asked for;
// without it a backfill is what it was before: 3 rounds a site, each with its share of the run's time.
const DEEPEN = process.env.DEEPEN === 'on';
const LOCK_WAIT_MS = Number(process.env.LOCK_WAIT_MIN ?? (MODE === 'backfill' ? 240 : 0)) * 60_000;
const LOCK_POLL_MS = Number(process.env.LOCK_POLL_SEC || 60) * 1000;
const PLAYWRIGHT_DIR = process.env.PLAYWRIGHT_DIR || path.join(DATA_ROOT, 'tooling');

// ---------- files ----------
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

// write, fsync, rename: a crash leaves either the old file or the new one, never half of one
function writeText(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

function writeJson(file, value) {
  writeText(file, JSON.stringify(value, null, 1));
}

function log(...parts) {
  const line = `${new Date().toISOString()} ${parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ')}`;
  console.log(line);
  try { fs.appendFileSync(RUN_LOG, line + '\n'); } catch {}
}

// ---------- run record ----------
const run = {
  runId: RUN_ID,
  version: process.env.COLLECTOR_VERSION || null,
  pid: process.pid,
  node: process.version,
  playwright: null,
  startedAt: new Date().toISOString(),
  heartbeatAt: new Date().toISOString(),
  endedAt: null,
  status: 'running',
  exitCode: null,
  stopReason: null,
  mode: MODE,
  config: { mode: MODE, limit: LIMIT, lockWaitMin: LOCK_WAIT_MS / 60_000, out: OUT, stateDir: STATE_DIR, queue: QUEUE_FILE, blocklists: BLOCKLIST_FILES, quarantine: QUARANTINE_FILE, minFreeGb: MIN_FREE_GB, watchdogMin: WATCHDOG_MS / 60_000 },
  queue: null,
  disk: { startGb: null, endGb: null },
  counts: { selected: 0, captured: 0, failed: 0, denied: 0, quarantined: 0, retries: 0, unchanged: 0, skipped: null },
  sites: [],
  log: RUN_LOG,
};

function saveRun() {
  run.heartbeatAt = new Date().toISOString();
  writeJson(RUN_FILE, run);
}

// The only way out once the record exists. Idempotent; picks the status from what happened.
let finished = false;
function finish(stopReason, forcedStatus) {
  if (finished) return;
  finished = true;
  run.stopReason = run.stopReason || stopReason || null;
  const c = run.counts;
  let status = forcedStatus;
  if (!status) {
    if (c.selected === 0 && !run.stopReason) status = 'empty';
    else if (run.stopReason) status = c.captured > 0 ? 'partial' : 'failure';
    else if (c.failed + c.denied === 0 && c.captured + c.unchanged === c.selected) status = 'success';
    else status = c.captured > 0 ? 'partial' : 'failure';
  }
  run.status = status;
  run.exitCode = EXIT_CODE[status];
  run.endedAt = new Date().toISOString();
  try { run.disk.endGb = +freeGb(OUT).toFixed(1); } catch {}
  saveRun();
  writeJson(LAST_RUN_FILE, run);
  if (status === 'success') writeJson(LAST_SUCCESS_FILE, run);
  log(`[collector] end run=${RUN_ID} status=${status} exit=${run.exitCode} reason=${run.stopReason || '-'} counts=${JSON.stringify(c)}`);
  releaseLock();
  process.exitCode = run.exitCode;
}

// ---------- guards ----------
function freeGb(dir) {
  let d = dir;
  while (!fs.existsSync(d)) d = path.dirname(d);
  const s = fs.statfsSync(d);
  return (s.bavail * s.bsize) / 1024 ** 3;
}

function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

let holdsLock = false;

function acquireLock() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(LOCK_FILE, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, runId: RUN_ID, startedAt: run.startedAt, out: OUT }));
      fs.closeSync(fd);
      holdsLock = true;
      return { ok: true };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let holder = null;
      try { holder = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')); } catch {}
      if (holder && isAlive(holder.pid)) return { ok: false, holder };
      log('[collector] removing stale lock', holder || '(unreadable)');
      fs.rmSync(LOCK_FILE, { force: true });
    }
  }
  return { ok: false, holder: null };
}

// Takes the lock, waiting for a run that holds it for up to LOCK_WAIT_MS. The run record stays 'running' while it waits.
async function acquireLockWaiting() {
  const giveUpAt = Date.now() + LOCK_WAIT_MS;
  for (let polls = 0; ; polls++) {
    const lock = acquireLock();
    if (lock.ok || Date.now() >= giveUpAt) return { ...lock, waitedMin: +((Date.now() - (giveUpAt - LOCK_WAIT_MS)) / 60_000).toFixed(1) };
    if (polls === 0) log(`[collector] mode=${MODE} waiting for the lock held by pid ${lock.holder?.pid ?? '?'} (run ${lock.holder?.runId ?? '?'}); will wait up to ${LOCK_WAIT_MS / 60_000} min, checking every ${LOCK_POLL_MS / 1000}s`);
    saveRun();
    await sleep(Math.min(LOCK_POLL_MS, Math.max(0, giveUpAt - Date.now())));
  }
}

function releaseLock() {
  if (!holdsLock) return;
  try { if (JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')).pid === process.pid) fs.unlinkSync(LOCK_FILE); } catch {}
  holdsLock = false;
}

// A record still marked running while we hold the lock belongs to a run that was killed hard.
function closeAbandonedRuns() {
  for (const f of fs.readdirSync(RUNS_DIR)) {
    if (!f.endsWith('.json') || f === path.basename(RUN_FILE)) continue;
    const file = path.join(RUNS_DIR, f);
    const r = readJson(file, null);
    if (!r || r.status !== 'running') continue;
    r.status = 'failure';
    r.exitCode = EXIT_CODE.failure;
    r.stopReason = 'abandoned: process died without finishing (closed by ' + RUN_ID + ')';
    r.endedAt = r.heartbeatAt;
    writeJson(file, r);
    log(`[collector] closed abandoned run ${r.runId} (last heartbeat ${r.heartbeatAt})`);
  }
}

// ---------- queue + lists ----------
// Read the queue as one consistent snapshot: size and mtime unchanged across the read, file not
// touched in the last 2s, and every JSON line parses. The weekly seed refresh may be mid-write.
async function snapshotQueue(file) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const before = fs.statSync(file);
    const text = fs.readFileSync(file, 'utf8');
    const after = fs.statSync(file);
    const stable = before.size === after.size && before.mtimeMs === after.mtimeMs && Date.now() - after.mtimeMs > 2000;
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    const parses = lines.every((l) => { if (!l.startsWith('{')) return true; try { JSON.parse(l); return true; } catch { return false; } });
    if (stable && parses) {
      return { lines, info: { file, lines: lines.length, sha256: crypto.createHash('sha256').update(text).digest('hex'), mtime: after.mtime.toISOString(), attempts: attempt } };
    }
    log(`[collector] queue not stable yet (attempt ${attempt}, stable=${stable}, parses=${parses}); waiting`);
    await sleep(3000);
  }
  throw new Error('queue_unstable: ' + file);
}

function loadDomainList(file) {
  if (!fs.existsSync(file)) return new Set();
  return new Set(fs.readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.replace(/#.*$/, '').trim().toLowerCase()).filter(Boolean));
}

function quarantine(host, why) {
  if (closing) return;
  if (loadDomainList(QUARANTINE_FILE).has(host)) return;
  fs.appendFileSync(QUARANTINE_FILE, `${host} # ${TODAY} ${why}\n`);
  run.counts.quarantined++;
  log(`  quarantined ${host}: ${why}`);
}

// A host let back in also loses its strikes, so one quarantined after 3 hard fails is not quarantined again by its next one.
function letReleasedHostsBackIn() {
  if (!fs.existsSync(RELEASED_FILE)) return;
  const releases = readReleases(fs.readFileSync(RELEASED_FILE, 'utf8'));
  const { text, released } = releaseHosts(fs.readFileSync(QUARANTINE_FILE, 'utf8'), releases);
  if (!released.length) return;
  writeText(QUARANTINE_FILE, text);
  const fails = readJson(FAILS_FILE, {});
  for (const host of released) delete fails[host];
  writeJson(FAILS_FILE, fails);
  log(`[collector] let back in: ${released.join(', ')}`);
}

// denied → quarantined at once; any other hard fail → a strike, quarantined on the third
function recordHardFail(host, kind, reason) {
  // a run that is being stopped writes no strike: the failure may be the stop itself
  if (closing) return 0;
  const fails = readJson(FAILS_FILE, {});
  const entry = fails[host] || { count: 0, reasons: [] };
  entry.count += 1;
  entry.reasons = [...entry.reasons, `${TODAY}: ${kind}: ${reason}`].slice(-HARD_FAILS_BEFORE_QUARANTINE);
  fails[host] = entry;
  writeJson(FAILS_FILE, fails);
  if (kind === 'denied') quarantine(host, `denied: ${reason}`);
  else if (entry.count >= HARD_FAILS_BEFORE_QUARANTINE) quarantine(host, `after ${entry.count} hard fails: ${reason}`);
  return entry.count;
}

// A strike, unless the fault is this computer's for any of the hosts that gave no answer (`unanswered`, a list of { host, error }).
// Then the run record says why there is none.
async function strikeIfSiteAtFault(host, kind, reason, unanswered, site, outcome) {
  const faults = await Promise.all(unanswered.map((silence) => ownSideFault(silence.host, silence.error)));
  const fault = faults.find(Boolean);
  if (!fault) { site.hardFailCount = recordHardFail(host, kind, reason); return; }
  outcome.reason += ` (no strike: ${fault})`;
  log(`  no strike for ${host}: ${fault}`);
}

// ---------- one site ----------
const pageWasCaptured = (r) => !isBlocked(r) && ['ok', 'clipped'].includes(r.shot);
const isDuplicate = (r) => !isBlocked(r) && r.shot === 'duplicate';
// Shot values of a page that loaded fine and is not one to keep.
const NOT_WANTED = ['same-layout', 'off-site', 'sign-in'];

// Loads the home page and returns its links. A new site takes the home page's desktop capture here, so its
// shots are real. A backfill only reads the links: the home page was captured before and is not captured again.
async function loadHome(browser, host, home, rules, results, backfill, outcome, deadline, mark) {
  // The browser's error names the address it was asked for, not the one a redirect led to. Only this site's contexts are
  // watched: other sites are captured through the same browser at the same time.
  let unansweredBy = new URL(home).hostname;
  const onContext = (context) => context.on('requestfailed', (request) => {
    if (request.isNavigationRequest()) unansweredBy = new URL(request.url()).hostname;
  });
  const options = { site: host, shotsDir: SHOTS, enterCover: rules, onContext, ...(backfill ? { linksOnly: true } : { collectLinks: true }) };
  let h;
  for (let attempt = 0; ; attempt++) {
    if (attempt === 0 && Date.now() + CAPTURE_NEED_MS > deadline) {
      // no capture is begun that the deadline cannot hold
      h = { error: 'the run ended before the home page was opened', ...mark };
      outcome.attempts = 0;
      break;
    }
    h = { ...await capture(browser, home, 'desktop', 'home', { ...options, timeLimitMs: limitBefore(deadline) }), ...mark };
    outcome.attempts = attempt + 1;
    const kind = classifyBlock(h);
    if (kind !== 'transient' || attempt >= TRANSIENT_RETRIES || Date.now() + RETRY_BACKOFF_MS[attempt] + CAPTURE_NEED_MS > deadline) break;
    run.counts.retries++;
    log(`  transient (${blockReason(h)}); retry ${attempt + 1}/${TRANSIENT_RETRIES} in ${RETRY_BACKOFF_MS[attempt] / 1000}s`);
    if (!backfill) { h.retriedAfter = true; delete h.links; results.push(h); }
    await sleep(RETRY_BACKOFF_MS[attempt]);
  }
  if (h.error && !h.status) h.unansweredBy = unansweredBy;
  return h;
}

// Opens a site at one address: its robots.txt, then its home page. Returns { home, rules, h, failure }: `h` is the home page when
// it was loaded, `failure` is why the site cannot be captured there, { kind, reason, unanswered }, with the kinds of classifyBlock.
async function openSite({ home, rules, unanswered }, loadHomePage) {
  if (rules.unavailable) {
    // Not a refusal by the site, so at most a strike (quarantined on the third) and not the immediate quarantine of a denial.
    const alsoSilent = unanswered.slice(1).map((silence) => `; ${silence.host}: ${silence.error}`);
    return { home, rules, failure: { kind: 'transient', reason: `robots.txt unavailable: ${rules.unavailable}${alsoSilent.join('')}`, unanswered } };
  }
  if (!robotsAllows(rules, home)) return { home, rules, failure: { kind: 'denied', reason: 'robots.txt disallows the home page', unanswered: [] } };
  const h = await loadHomePage(home, rules);
  const kind = classifyBlock(h);
  if (!kind) return { home, rules, h };
  const silent = h.unansweredBy ? [{ host: h.unansweredBy, error: blockReason(h) }] : [];
  return { home, rules, h, failure: { kind, reason: blockReason(h), unanswered: silent } };
}

// Opens a site at the address findSiteAddress gives, or at its Thai address when that one has no usable page or is not in Thai.
// A refusal is final, so it never leads to another address. Neither does a near-empty page, which may be a bot check.
// A foreign site with no Thai address to go to is a failure, `not-thai`, so it stays out of the library.
async function openSiteInThai(browser, { host, url, sourceAddress }, loadHomePage, deadline) {
  const opened = await openSite(await findSiteAddress(url, { until: DEEPEN ? deadline : Infinity }), loadHomePage);
  const stays = opened.failure ? ['denied', 'thin'].includes(opened.failure.kind) : isThaiSite(host, opened.h);
  if (stays) return opened;
  const { kind, reason, unanswered } = opened.failure ?? { kind: 'not-thai', reason: 'the home page is not in Thai', unanswered: [] };
  // Each address looked at, and then the home page opened there, take a whole capture's time; without it the site is taken
  // again later, and that is no strike.
  const hasTime = () => Date.now() + 2 * CAPTURE_NEED_MS + DELAY_MS <= deadline;
  const interrupted = { kind: 'transient', reason: 'the run ended before the Thai address was tried', unanswered: [], interrupted: true };
  if (!hasTime()) return { ...opened, failure: interrupted };
  const thai = await findThaiAddress(browser, opened.home, sourceAddress, hasTime, DEEPEN ? deadline : Infinity);
  if (thai.outOfTime) return { ...opened, failure: interrupted };
  if (thai.home) {
    log(`  ${kind}: ${reason} at ${opened.home}; using ${thai.home}`);
    await sleep(DELAY_MS);
    return openSite(thai, loadHomePage);
  }
  return { ...opened, failure: { kind, reason: [reason, ...thai.problems].join('; '), unanswered: [...unanswered, ...thai.unanswered] } };
}

// entry is the ledger entry of a backfill host; undefined for a new site.
async function captureSite(browser, queued, results, entry, { extraUntil, runStopsAt }) {
  const { host, url: knownHome, edition } = queued;
  // carried by every record into the database, where publish tells these pages from the ones the edition replaces
  const mark = edition && { edition };
  const warmUp = edition && new URL(edition).search ? edition : undefined;
  const backfill = !!entry;
  const have = entry?.kinds ?? {};
  const startedAt = Date.now();
  const deadline = Math.min(startedAt + SITE_BUDGET_MS, runStopsAt);
  const outcome = { host, outcome: null, attempts: 0, reason: null, captured: {}, addresses: { desktop: [], mobile: [] }, layouts: {}, tried: [], complete: false };
  log('==', host, backfill ? `(backfill, has ${Object.keys(have).join(',') || 'nothing'})` : '(new)');

  const loadHomePage = (url, rules) => loadHome(browser, host, url, rules, results, backfill, outcome, deadline, mark);
  // A recorded home can be the Thai edition. A www retry can open another edition even when it adds only a prefix.
  const { home, rules, h, failure } = have.home || edition
    ? await openSite(await findSiteAddress(knownHome, { tryWww: !have.home, until: DEEPEN ? deadline : Infinity }), loadHomePage)
    : await openSiteInThai(browser, queued, loadHomePage, deadline);
  if (home !== knownHome) log(`  queued as ${knownHome}, opened at ${home}`);

  const site = { site: host, home, mode: MODE, robotsRules: rules.length };
  const links = h?.links || [];
  if (h) {
    delete h.links;
    // kept on the site so the exclusion rule can read the home page, which a backfill does not add to results
    site.homeReading = { title: h.title, description: h.description, keywords: h.keywords, textSample: h.textSample, siteNames: h.siteNames };
    if (!backfill && outcome.attempts) results.push(h);
    site.mainBlocked = !backfill && !!failure;
    if (failure) site.blockKind = failure.kind;
  }
  if (failure) {
    // A new site that fails is dropped from today's ingest (hardFail). A backfill host already has good pages, so its failure must not hide them.
    if (backfill) site.backfillBlocked = true; else site.hardFail = true;
    if (failure.kind === 'denied' && !h) site.deniedBy = 'robots.txt';
    outcome.interrupted = failure.interrupted ?? (failure.kind === 'transient' && Date.now() + CAPTURE_NEED_MS > deadline);
    outcome.outcome = failure.kind === 'denied' ? 'denied' : 'failed';
    outcome.reason = h ? `${failure.kind}: ${failure.reason}` : failure.reason;
    // A backfill host gets a strike only when the site says no; a hiccup just costs it one of its backfill tries.
    if (!outcome.interrupted && (!backfill || failure.kind === 'denied')) await strikeIfSiteAtFault(host, failure.kind, failure.reason, failure.unanswered, site, outcome);
    return { site, outcome };
  }

  const { stop, failed, moreToTry } = await takePages(browser, { home, rules, links, results, entry, outcome, deadline, extraUntil, runStopsAt, homeRecord: h, edition, mark, warmUp });
  if (stop === 'not-thai') {
    site.hardFail = true;
    outcome.outcome = 'failed';
    outcome.reason = 'the home page was not captured in Thai at both sizes';
    await strikeIfSiteAtFault(host, 'not-thai', outcome.reason, [], site, outcome);
    return { site, outcome };
  }
  site.pagesCaptured = Object.keys(outcome.captured);
  site.pagesFailed = failed;
  // The edition's home page is taken at desktop size on loading; a run that ends before the mobile size is checked has no
  // home page to keep, and the site is taken again.
  if (edition && !backfill && !outcome.captured.home) {
    site.hardFail = true;
    outcome.outcome = 'failed';
    outcome.interrupted = true;
    outcome.reason = `the run ended before the home page was taken at both sizes (${stop})`;
    return { site, outcome };
  }
  site.stoppedAt = stop;
  if (stop === 'site time budget') site.truncated = 'site time budget spent';
  site.ms = Date.now() - startedAt;
  // Nothing more can be taken when the site is full, or every way to a new layout was tried.
  outcome.complete = ['ceiling', 'free allowance'].includes(stop) || (['no links left', 'no new layout'].includes(stop) && !failed.length);
  if (outcome.complete) outcome.closedBy = stop;
  if (moreToTry !== undefined) outcome.moreToTry = moreToTry;
  outcome.interrupted = ['run time', 'time', 'site time budget'].includes(stop);
  site.hardFail = false;
  if (backfill && !site.pagesCaptured.length && failed.length) { outcome.outcome = 'failed'; outcome.reason = 'no page captured'; }
  else if (backfill && !site.pagesCaptured.length) outcome.outcome = 'unchanged';
  else outcome.outcome = 'captured';
  return { site, outcome };
}

// Opens pages until the visit ends: the home page, one per page kind, the empty pages, then pages the chooser offers.
// Fills in results and outcome. Returns { stop: why it ended, failed: [page names] }.
async function takePages(browser, { home, rules, links, results, entry, outcome, deadline, extraUntil, runStopsAt, homeRecord, edition, mark, warmUp }) {
  // The visit's own end counts too when deepening: its sitemap read and pages stop there, not only at the run's end.
  const stopsAt = DEEPEN ? deadline : runStopsAt;
  const have = entry?.kinds ?? {};
  const held = Object.keys(have).length;
  const room = entry && DEEPEN ? pagesToAdd(entry, PAGES_PER_VISIT) : entry ? Math.min(PAGES_PER_VISIT, PAGES_PER_SITE - held) : Math.min(PAGES_PER_VISIT, PAGES_PER_SITE);
  const failed = [];
  const stopWhenFull = () => {
    if (held + newPages >= PAGES_PER_SITE) return 'ceiling';
    return entry && DEEPEN && held + newPages - (entry.deepenFrom ?? held) >= FREE_EXTRA_PAGES ? 'free allowance' : 'visit limit';
  };
  if (room <= 0) return { stop: held >= PAGES_PER_SITE || !DEEPEN ? 'ceiling' : 'free allowance', failed };
  let sitemapRead = false;
  // moreToTry is known only once the sitemap was read: before that the chooser has seen only the links of the pages kept
  const end = (stop) => ({ stop, failed, ...(sitemapRead && { moreToTry: chooser.left((candidate) => !unpassed(candidate)) }) });

  // Where the site's kept shots ended up, per size. A ledger entry from before addresses were kept has only the
  // addresses asked for.
  const known = entry?.addresses ?? { desktop: Object.values(have), mobile: Object.values(have) };
  const seen = { desktop: new Set(known.desktop.map(addressKey)), mobile: new Set(known.mobile.map(addressKey)) };
  const keep = (r) => {
    if (!pageWasCaptured(r)) return;
    const address = r.finalUrl ?? r.url;
    if (seen[r.viewport].has(addressKey(address))) return;
    seen[r.viewport].add(addressKey(address));
    outcome.addresses[r.viewport].push(address);
  };

  const passed = new Set(entry?.tried ?? []);
  // An address is known when it was tried, or a kept shot of either size ended on it, redirects included. A site's links and
  // sitemap can hold addresses Node's URL parser refuses, such as a host with a typed space; such an address is no page to open.
  const unpassed = (url) => {
    if (!URL.canParse(url)) return false;
    const key = addressKey(url);
    return !passed.has(key) && !seen.desktop.has(key) && !seen.mobile.has(key);
  };
  const layouts = Object.values(entry?.layouts ?? {});
  const chooser = createPageChooser(home, rules, new Set([...passed, ...seen.desktop, ...seen.mobile, ...Object.values(have).map(addressKey)]));
  // one rule for every way a page is chosen: nothing is offered whose address a kept shot or an earlier try already holds
  const offer = (href, source, text) => { if (unpassed(href)) chooser.add(href, source, text); };
  for (const link of links) offer(link.href, link.inNav ? 0 : 1, link.text);
  const menu = createMenuWords();
  for (const link of links) menu.note(link);

  const first = [];
  if (!entry) {
    // the home page's desktop capture was taken while its links were read
    keep(homeRecord);
    if (pageWasCaptured(homeRecord)) { layouts.push(homeRecord.layout); outcome.layouts.home = homeRecord.layout; }
    first.push({ name: 'home', url: home, desktop: homeRecord });
  } else if (!have.home) first.push({ name: 'home', url: home });
  // an entry from before layouts were kept learns its home page's from the links load
  if (have.home && !entry.layouts?.home && homeRecord.layout) { layouts.push(homeRecord.layout); outcome.layouts.home = homeRecord.layout; }
  const kinds = pickPages(home, links.filter((link) => unpassed(link.href)), rules, have).map((pick) => ({ name: pick.kind, url: pick.url }));
  const empty = [];
  const notFound = new URL(NOT_FOUND_PATH, home).href;
  if (!have['not-found'] && unpassed(notFound) && robotsAllows(rules, notFound)) empty.push({ name: 'not-found', url: notFound, emptyPage: 'not-found' });
  const cart = !have['empty-cart'] && cartLink(home, links, rules);
  if (cart && unpassed(cart)) empty.push({ name: 'empty-cart', url: cart, emptyPage: 'empty-cart' });

  let newPages = 0;
  let withoutNewLayout = 0;
  let refusals = 0;
  async function nextPage() {
    if (first.length) return first.shift();
    // a page taken since the list was made may have ended on the address of one still in it
    for (const list of [kinds, empty]) list.splice(0, list.length, ...list.filter((p) => unpassed(p.url)));
    // the page kinds leave the empty pages their room
    if (kinds.length && newPages < room - empty.length) return kinds.shift();
    if (empty.length) return empty.shift();
    if (Date.now() >= extraUntil) return { stop: 'time' };
    if (!sitemapRead) {
      sitemapRead = true;
      for (const url of await sitemapUrls(new URL(home).origin, rules, undefined, stopsAt - PAGE_RESERVE_MS)) offer(url, 3);
      if (Date.now() + PAGE_RESERVE_MS > stopsAt) return { stop: 'run time' };
    }
    const url = chooser.next((candidate) => !unpassed(candidate));
    return url ? { name: pageName(url), url } : { stop: 'no links left' };
  }

  for (;;) {
    if (newPages >= room) return end(stopWhenFull());
    if (withoutNewLayout >= PAGES_WITHOUT_NEW_LAYOUT) return end('no new layout');
    if (refusals >= REFUSALS_IN_A_ROW) return end('refused');
    if (Date.now() > deadline) return end(deadline === runStopsAt ? 'run time' : 'site time budget');
    if (Date.now() >= stopsAt - PAGE_RESERVE_MS) return end('run time');
    const p = await nextPage();
    if (p.stop) return end(p.stop);
    if (Date.now() + PAGE_RESERVE_MS > stopsAt) return end('run time');
    chooser.opened(p.url);

    const shots = p.desktop ? [p.desktop] : [];
    let cut = false;
    for (const vp of p.desktop ? ['mobile'] : ['desktop', 'mobile']) {
      await sleep(DELAY_MS);
      if (Date.now() + CAPTURE_NEED_MS > stopsAt) { cut = true; break; }
      // layouts are compared at desktop size, and links are read there
      const choosing = vp === 'desktop' && { layouts: p.name === 'home' ? undefined : layouts, collectLinks: true };
      const r = { ...await capture(browser, p.url, vp, p.name, { site: outcome.host, shotsDir: SHOTS, seen: seen[vp], emptyPage: p.emptyPage, warmUp, ...(p.name === 'home' && { enterCover: rules }), ...choosing, timeLimitMs: limitBefore(stopsAt) }), ...mark };
      log(`  ${p.name} ${vp} status=${r.status} h=${r.height} shot=${r.shot} ${r.error || ''}`);
      const found = r.links ?? [];
      delete r.links;
      const words = menu.of(p.url);
      if (words) r.menu = words;
      results.push(r);
      shots.push(r);
      keep(r);
      if (vp !== 'desktop') continue;
      if (pageWasCaptured(r)) {
        layouts.push(r.layout);
        outcome.layouts[p.name] = r.layout;
        for (const link of found) { offer(link.href, 2, link.text); menu.note(link); }
      } else if (isBlocked(r) || NOT_WANTED.includes(r.shot) || r.shot === 'duplicate') break; // the other size would fare the same
    }

    if (cut && !shots.length) return end('run time');

    // The pages an edition replaces leave the library once it has any page, so its home page has to be Thai at both sizes.
    if (edition && !entry && p.name === 'home' && !(shots.length === 2 && shots.every((r) => pageWasCaptured(r) && isThaiPage(r)))) {
      return end('not-thai');
    }

    const [desktop] = shots;
    // a page served in full that names its CAPTCHA is a form, not a refusal, and would read the same every visit
    const form = /captcha/i.test(desktop.blockText ?? '') && desktop.status === 200 && desktop.textLen >= 200;
    const refused = !p.emptyPage && !form && (classifyBlock(desktop) === 'denied' || (!!desktop.error && !desktop.status));
    refusals = refused ? refusals + 1 : 0;
    withoutNewLayout = desktop.viewport === 'desktop' && pageWasCaptured(desktop) ? 0 : withoutNewLayout + 1;
    // With deepening, on a site already held a page counts when either size was shot, which is what the library takes in; the
    // free pages are counted by that one rule. Without it a page counts as it did before: both sizes. A new site's page needs both sizes, and one without is tried again by a backfill.
    const whole = shots.length === 2 && shots.every(pageWasCaptured);
    if (whole || (entry && DEEPEN && shots.some(pageWasCaptured))) {
      outcome.captured[p.name] = p.url;
      newPages++;
    } else if (cut) {
      return end('run time');
    } else if (isDuplicate(desktop) || NOT_WANTED.includes(desktop.shot) || form || (p.emptyPage && isBlocked(desktop))) {
      outcome.tried.push(addressKey(p.url));
    } else failed.push(p.name);
  }
}

// ---------- the machine ----------
// What the run asked of the machine, kept in the run record to decide how many sites a runner can take at once.
const availableMiB = () => os.freemem() / 2 ** 20;
const cpuTimes = () => os.cpus().reduce((sum, { times }) => ({ idle: sum.idle + times.idle, all: sum.all + Object.values(times).reduce((a, b) => a + b, 0) }), { idle: 0, all: 0 });

function startMeter() {
  const totalMiB = os.totalmem() / 2 ** 20;
  const m = { cpus: os.cpus().length, totalMiB: Math.round(totalMiB), minAvailableMiB: Math.round(availableMiB()), peakUsedMiB: 0, peakCpuPercent: 0, peakLoad1: 0, samples: 0 };
  let before = cpuTimes();
  const sample = () => {
    const now = cpuTimes();
    const spent = now.all - before.all;
    if (spent > 0) m.peakCpuPercent = Math.max(m.peakCpuPercent, Math.round(100 * (1 - (now.idle - before.idle) / spent)));
    before = now;
    const free = availableMiB();
    m.minAvailableMiB = Math.min(m.minAvailableMiB, Math.round(free));
    m.peakUsedMiB = Math.max(m.peakUsedMiB, Math.round(totalMiB - free));
    m.peakLoad1 = Math.max(m.peakLoad1, +os.loadavg()[0].toFixed(2));
    m.samples++;
  };
  const timer = setInterval(sample, 10_000);
  timer.unref();
  return { stop() { clearInterval(timer); sample(); return m; } };
}

// Sites in progress. With others running, a new one waits for memory; alone, it always goes.
let inFlight = 0;
// Set when the run is being stopped: no worker may write the checkpoint or the ledger from then on.
let closing = false;
async function roomForAnotherSite(until) {
  let said = false;
  while (availableMiB() < MIN_AVAILABLE_MIB) {
    if (inFlight === 0) return true;
    if (Date.now() >= until) return false;
    if (!said) { said = true; log(`[collector] ${Math.round(availableMiB())} MiB available, under ${MIN_AVAILABLE_MIB}: the next site waits for one to end`); }
    await sleep(pause(5000));
  }
  return true;
}

// ---------- main ----------
let browser = null;

async function stopAndExit(reason) {
  // the first reason stands: the stop makes the visits under way fail, and their errors come after it
  if (closing) return;
  log(`[collector] stopping: ${reason}`);
  // Workers are shut out before the lock is let go, so a visit under way cannot write after another run has taken the lock.
  closing = true;
  const closed = browser ? browser.close().catch(() => {}) : Promise.resolve();
  await Promise.race([closed, sleep(5000)]);
  finish(reason);
  process.exit(run.exitCode);
}

async function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  run.disk.startGb = +freeGb(OUT).toFixed(1);
  saveRun();
  log(`[collector] start run=${RUN_ID} version=${run.version} mode=${MODE} limit=${LIMIT} out=${OUT} state=${STATE_DIR}`);
  if (REQUESTED_LIMIT > MAX_SITES_PER_RUN) log(`[collector] LIMIT=${REQUESTED_LIMIT} clamped to ${MAX_SITES_PER_RUN}`);

  if (!['new', 'backfill'].includes(MODE)) return finish(`MODE must be new or backfill, got ${JSON.stringify(MODE)}`, 'failure');
  if (run.disk.startGb < MIN_FREE_GB) return finish(`low_disk_at_start: ${run.disk.startGb} GB < ${MIN_FREE_GB} GB`, 'failure');

  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stopAndExit(`signal ${sig}`));
  // An end given by the caller counts from before the wait for the lock, and stays until the browser is closed.
  let watchdog;
  const armWatchdog = () => {
    const watchdogMs = WATCHDOG_AT ? Math.max(1000, WATCHDOG_AT - Date.now()) : WATCHDOG_MS;
    watchdog = setTimeout(() => stopAndExit(`watchdog: run exceeded ${Math.round(watchdogMs / 60_000)} min`), watchdogMs);
  };
  if (WATCHDOG_AT) armWatchdog();
  const lock = await acquireLockWaiting();
  if (!lock.ok) {
    const reason = `lock held by ${lock.holder ? `pid ${lock.holder.pid} run ${lock.holder.runId ?? '?'} since ${lock.holder.startedAt}` : 'another process'}; gave up after waiting ${lock.waitedMin} min`;
    log(`[collector] mode=${MODE} exiting without a run: ${reason}`);
    clearTimeout(watchdog);
    return finish(reason, 'lock_contention');
  }
  if (lock.waitedMin > 0) log(`[collector] got the lock after waiting ${lock.waitedMin} min`);
  if (!watchdog) armWatchdog();
  const heartbeat = setInterval(() => { try { saveRun(); } catch {} }, HEARTBEAT_MS);
  heartbeat.unref();

  closeAbandonedRuns();
  if (!fs.existsSync(QUARANTINE_FILE)) fs.writeFileSync(QUARANTINE_FILE, '# Hosts the collector stopped taking. Delete a line, or name it in data/released-hosts.txt, to let one back in.\n');
  letReleasedHostsBackIn();

  const queue = await snapshotQueue(QUEUE_FILE);
  run.queue = queue.info;
  const blocklist = new Set(BLOCKLIST_FILES.flatMap((f) => [...loadDomainList(f)]));
  const todaysResults = readJson(RESULTS_FILE, { sites: [], results: [] });
  const migration = migrateLedger(readJson(LEDGER_FILE, {}), readResultsFile);
  if (migration.migrated) {
    writeJson(LEDGER_FILE, migration.ledger);
    log(`[collector] ledger: added page kinds to ${migration.migrated} older entries`);
  }
  if (MODE === 'backfill' && DEEPEN) {
    const { ledger, reopened } = reopenCappedSites(migration.ledger, TODAY);
    if (reopened) {
      migration.ledger = ledger;
      writeJson(LEDGER_FILE, ledger);
      log(`[collector] ledger: opened ${reopened} sites the limit of 3 backfills had closed`);
    }
  }
  const { sites: SITES, skipped } = selectSites(queue.lines, {
    blocklist,
    quarantine: loadDomainList(QUARANTINE_FILE),
    ledger: migration.ledger,
    doneToday: new Set(todaysResults.sites.map((s) => s.site)),
    editions: loadSiteEditions(EDITIONS_FILE),
  }, { mode: MODE, limit: LIMIT, deepen: DEEPEN });
  run.counts.selected = SITES.length;
  run.counts.skipped = skipped;
  saveRun();
  log(`[collector] mode=${MODE} selected=${SITES.length} skipped=${JSON.stringify(skipped)}`);
  if (!SITES.length) { clearTimeout(watchdog); return finish(null); }

  const require = createRequire(path.join(PLAYWRIGHT_DIR, 'package.json'));
  run.playwright = require('playwright/package.json').version;
  const { chromium } = require('playwright');
  fs.mkdirSync(SHOTS, { recursive: true });
  // The wait for the lock or the queue may have used the time up; no browser is started for work that cannot begin.
  if (DEADLINE_AT && Date.now() + PAGE_RESERVE_MS > DEADLINE_AT) {
    clearTimeout(watchdog);
    // no site was started, so none counts as selected: the wrapper must read this as out of time, not as sites that failed
    run.counts.selected = 0;
    log('[collector] the end came before the browser could start');
    return finish(null);
  }
  browser = await chromium.launch({ headless: true });

  const results = todaysResults.results;
  const sites = todaysResults.sites;
  // One clock for the whole run: sites, pages and the new sites' shares all end at runStopsAt.
  // Without a budget the watchdog's end less a margin stands in, so a visit is not cut by it and what was taken is saved.
  // Without deepening and without an end from the caller, a run takes work until the watchdog, as it did before; the new sites'
  // shares of time are then counted to the watchdog's end.
  const runEndsAt = Date.now() + WATCHDOG_MS;
  const runStopsAt = DEADLINE_AT ?? (DEEPEN ? runEndsAt - Math.min(RUN_END_MARGIN_MS, WATCHDOG_MS * 0.1) : Infinity);
  const backfill = MODE === 'backfill';
  const meter = startMeter();
  let nextSite = 0;
  let started = 0;
  let stopped = false;

  // Sites are captured side by side, each site's own pages one after the other with the usual pause between them.
  async function worker() {
    for (;;) {
      if (closing || stopped || nextSite >= SITES.length || Date.now() >= runStopsAt - PAGE_RESERVE_MS) return;
      const gb = freeGb(OUT);
      if (gb < MIN_FREE_GB) { run.stopReason = `low_disk_mid_run: ${gb.toFixed(1)} GB < ${MIN_FREE_GB} GB`; log(`[collector] ${run.stopReason}`); stopped = true; return; }
      if (inFlight > 0 && !await roomForAnotherSite(runStopsAt)) return;
      if (closing || stopped || nextSite >= SITES.length || Date.now() >= runStopsAt - PAGE_RESERVE_MS) return;
      const index = nextSite++;
      const queued = SITES[index];
      inFlight++;
      run.maxInFlight = Math.max(run.maxInFlight ?? 0, inFlight);
      started++;
      try {
        // A backfill round is bounded by its pages, the site's budget and the run's end. A new site's first visit shares the run's time.
        const share = (((Number.isFinite(runStopsAt) ? runStopsAt : runEndsAt) - Date.now()) * CONCURRENCY) / (SITES.length - index);
        const extraUntil = backfill && DEEPEN ? Infinity : Date.now() + Math.min(backfill ? Infinity : NEW_SITE_EXTRA_PAGES_MS, share);
        // The site's shots stay in its own list until the visit is whole: a checkpoint written by another site must not carry them.
        const taken = [];
        const { site, outcome } = await captureSite(browser, queued, taken, backfill ? readJson(LEDGER_FILE, {})[queued.host] : undefined, { extraUntil, runStopsAt });
        if (!closing) results.push(...taken);
        recordSite(queued, site, outcome, sites, results);
      } finally {
        inFlight--;
      }
      await sleep(DELAY_MS);
    }
  }

  function recordSite(queued, site, outcome, sites, results) {
    if (closing) return;
    sites.push(site);
    writeJson(RESULTS_FILE, { sites, results });
    const ledgerChange = { today: TODAY, out: OUT, runId: RUN_ID, captured: outcome.captured, addresses: outcome.addresses, layouts: outcome.layouts, tried: outcome.tried, complete: outcome.complete, closedBy: outcome.closedBy, moreToTry: outcome.moreToTry, interrupted: outcome.interrupted, backfill, deepen: DEEPEN, edition: queued.edition };
    if (['captured', 'unchanged'].includes(outcome.outcome) || (backfill && outcome.outcome === 'failed')) {
      // a failed backfill still counts as one of the host's tries
      const ledger = readJson(LEDGER_FILE, {});
      // a site captured as an edition starts over: the pages the entry had are the ones being replaced
      const previous = queued.edition && !backfill ? undefined : ledger[queued.host];
      ledger[queued.host] = entryAfterCapture(previous, ledgerChange);
      writeJson(LEDGER_FILE, ledger);
    }
    if (outcome.outcome === 'captured') run.counts.captured++;
    else if (outcome.outcome === 'unchanged') run.counts.unchanged++;
    else if (outcome.outcome === 'denied') run.counts.denied++;
    else run.counts.failed++;
    run.sites.push(outcome);
    saveRun();
  }

  // every worker is let finish before the lock is released or an error is raised, so no site is left writing after the run closes
  const ended = await Promise.allSettled(Array.from({ length: CONCURRENCY }, worker));
  const broke = ended.find((end) => end.status === 'rejected');
  if (broke) throw broke.reason;
  // sites the run had no time to start were not selected in any way that counts
  run.counts.selected = started;
  run.concurrency = CONCURRENCY;
  run.resources = meter.stop();
  log(`[collector] resources ${JSON.stringify(run.resources)}`);
  await browser.close();
  clearTimeout(watchdog);
  browser = null;
  finish(null);
}

process.on('exit', releaseLock);
main().catch((e) => {
  log('[collector] fatal', e.stack || String(e));
  if (!fs.existsSync(RUNS_DIR)) { console.error(e); process.exit(1); }
  stopAndExit(`error: ${e.message}`);
});
