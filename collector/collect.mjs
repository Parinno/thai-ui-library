// Daily capture collector, run by launchd with no bot or model in the loop.
// Grown from scripts/capture-batch.mjs on main (a328eb6 safety + queue520). Same caps and state:
// hard cap 50 sites, refuses to start under MIN_FREE_GB, checks disk again before every site,
// one run at a time (lock shared with capture-batch), host ledger, same-day skip, 3-strike quarantine.
// Adds: a run record per run (runs/<runId>.json) with heartbeat, status, exit code and counts,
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
//   QUARANTINE         quarantine list this collector appends to (default: <state>/quarantine.txt)
//   LIMIT              max sites this run (default 50, clamped to 1..50)
//   MIN_FREE_GB        free disk floor at start and before each site (default 20)
//   WATCHDOG_MIN       whole-run time limit in minutes (default 300)
//   PLAYWRIGHT_DIR     folder with node_modules/playwright (default: ~/thai-ui-library-data/tooling)
//   COLLECTOR_VERSION  deployed commit, copied into each run record
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DELAY_MS, sleep, slug, loadRobots, robotsAllows, capture, isBlocked, classifyBlock, blockReason, pickSecondary } from './page-capture.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(os.homedir(), 'thai-ui-library-data');

const MAX_SITES_PER_RUN = 50;
const HARD_FAILS_BEFORE_QUARANTINE = 3;
const TRANSIENT_RETRIES = 2; // so at most 3 attempts at a desktop home
const RETRY_BACKOFF_MS = [10_000, 30_000];
const SITE_BUDGET_MS = 15 * 60_000;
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
const QUARANTINE_FILE = process.env.QUARANTINE || path.join(STATE_DIR, 'quarantine.txt');
const REQUESTED_LIMIT = parseInt(process.env.LIMIT || String(MAX_SITES_PER_RUN), 10) || MAX_SITES_PER_RUN;
const LIMIT = Math.min(MAX_SITES_PER_RUN, Math.max(1, REQUESTED_LIMIT));
const MIN_FREE_GB = Number(process.env.MIN_FREE_GB || 20);
const WATCHDOG_MS = Number(process.env.WATCHDOG_MIN || 300) * 60_000;
const PLAYWRIGHT_DIR = process.env.PLAYWRIGHT_DIR || path.join(DATA_ROOT, 'tooling');

// ---------- files ----------
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

// write, fsync, rename: a crash leaves either the old file or the new one, never half of one
function writeJson(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, JSON.stringify(value, null, 1)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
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
  config: { limit: LIMIT, out: OUT, stateDir: STATE_DIR, queue: QUEUE_FILE, blocklists: BLOCKLIST_FILES, quarantine: QUARANTINE_FILE, minFreeGb: MIN_FREE_GB, watchdogMin: WATCHDOG_MS / 60_000 },
  queue: null,
  disk: { startGb: null, endGb: null },
  counts: { selected: 0, captured: 0, failed: 0, denied: 0, quarantined: 0, retries: 0, skipped: null },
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
    else if (c.failed + c.denied === 0 && c.captured === c.selected) status = 'success';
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

const inDomainList = (list, host) => [...list].some((b) => host === b || host.endsWith('.' + b));

function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}

function quarantine(host, why) {
  if (loadDomainList(QUARANTINE_FILE).has(host)) return;
  fs.appendFileSync(QUARANTINE_FILE, `${host} # ${TODAY} ${why}\n`);
  run.counts.quarantined++;
  log(`  quarantined ${host}: ${why}`);
}

// denied → quarantined at once; any other hard fail → a strike, quarantined on the third
function recordHardFail(host, kind, reason) {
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

function selectSites(lines, skip) {
  const out = [];
  const seen = new Set();
  const skipped = { blocked: 0, quarantined: 0, captured: 0, doneToday: 0 };
  for (const t of lines) {
    let url = t;
    try { const j = JSON.parse(t); url = j.url || j.home || j.origin || t; } catch {}
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/\//, '');
    const host = hostOf(url);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    if (inDomainList(skip.blocklist, host)) { skipped.blocked++; continue; }
    if (inDomainList(skip.quarantine, host)) { skipped.quarantined++; continue; }
    if (skip.ledger[host]) { skipped.captured++; continue; }
    if (skip.doneToday.has(host)) { skipped.doneToday++; continue; }
    out.push(url);
    if (out.length >= LIMIT) break;
  }
  return { sites: out, skipped };
}

// ---------- one site ----------
async function captureSite(browser, home, results) {
  const host = hostOf(home);
  const deadline = Date.now() + SITE_BUDGET_MS;
  const origin = new URL(home).origin;
  const rules = await loadRobots(origin);
  const site = { site: slug(home), home, robotsRules: rules.length };
  const outcome = { host, outcome: null, attempts: 0, reason: null };
  log('==', site.site);

  if (!robotsAllows(rules, home)) {
    site.hardFail = true;
    site.deniedBy = 'robots.txt';
    outcome.outcome = 'denied';
    outcome.reason = 'robots.txt disallows the home page';
    site.hardFailCount = recordHardFail(host, 'denied', outcome.reason);
    return { site, outcome };
  }

  const probe = await capture(browser, home, 'desktop', 'home', { defaults: true, shotsDir: SHOTS });
  results.push(probe);
  site.probeBlocked = isBlocked(probe);
  await sleep(DELAY_MS);

  let h;
  for (let attempt = 0; ; attempt++) {
    h = await capture(browser, home, 'desktop', 'home', { collectLinks: true, shotsDir: SHOTS });
    outcome.attempts = attempt + 1;
    const kind = classifyBlock(h);
    if (kind !== 'transient' || attempt >= TRANSIENT_RETRIES || Date.now() > deadline) break;
    run.counts.retries++;
    log(`  transient (${blockReason(h)}); retry ${attempt + 1}/${TRANSIENT_RETRIES} in ${RETRY_BACKOFF_MS[attempt] / 1000}s`);
    h.retriedAfter = true;
    delete h.links;
    results.push(h);
    await sleep(RETRY_BACKOFF_MS[attempt]);
  }
  const links = h.links || [];
  delete h.links;
  results.push(h);

  const kind = classifyBlock(h);
  site.mainBlocked = !!kind;
  if (kind) {
    // blocked: stop here, take no more pages from this site today
    site.hardFail = true;
    site.blockKind = kind;
    outcome.outcome = kind === 'denied' ? 'denied' : 'failed';
    outcome.reason = `${kind}: ${blockReason(h)}`;
    site.hardFailCount = recordHardFail(host, kind, blockReason(h));
    return { site, outcome };
  }

  const secondary = pickSecondary(home, links, rules);
  site.secondary = secondary;
  for (const p of [{ kind: 'home', url: home }, ...secondary]) {
    for (const vp of ['desktop', 'mobile']) {
      if (p.kind === 'home' && vp === 'desktop') continue;
      if (Date.now() > deadline) { site.truncated = 'site time budget spent'; break; }
      await sleep(DELAY_MS);
      const r = await capture(browser, p.url, vp, p.kind, { shotsDir: SHOTS });
      log(`  ${p.kind} ${vp} status=${r.status} h=${r.height} ${r.error || ''}`);
      results.push(r);
    }
  }
  site.hardFail = false;
  outcome.outcome = 'captured';
  return { site, outcome };
}

// ---------- main ----------
let browser = null;

async function stopAndExit(reason) {
  log(`[collector] stopping: ${reason}`);
  finish(reason);
  const closing = browser ? browser.close().catch(() => {}) : Promise.resolve();
  await Promise.race([closing, sleep(5000)]);
  process.exit(run.exitCode);
}

async function main() {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  run.disk.startGb = +freeGb(OUT).toFixed(1);
  saveRun();
  log(`[collector] start run=${RUN_ID} version=${run.version} limit=${LIMIT} out=${OUT} state=${STATE_DIR}`);
  if (REQUESTED_LIMIT > MAX_SITES_PER_RUN) log(`[collector] LIMIT=${REQUESTED_LIMIT} clamped to ${MAX_SITES_PER_RUN}`);

  if (run.disk.startGb < MIN_FREE_GB) return finish(`low_disk_at_start: ${run.disk.startGb} GB < ${MIN_FREE_GB} GB`, 'failure');

  const lock = acquireLock();
  if (!lock.ok) return finish(`lock held by ${lock.holder ? `pid ${lock.holder.pid} run ${lock.holder.runId || '(capture-batch)'} since ${lock.holder.startedAt}` : 'another process'}`, 'lock_contention');

  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stopAndExit(`signal ${sig}`));
  const watchdog = setTimeout(() => stopAndExit(`watchdog: run exceeded ${WATCHDOG_MS / 60_000} min`), WATCHDOG_MS);
  const heartbeat = setInterval(() => { try { saveRun(); } catch {} }, HEARTBEAT_MS);
  heartbeat.unref();

  closeAbandonedRuns();
  if (!fs.existsSync(QUARANTINE_FILE)) fs.writeFileSync(QUARANTINE_FILE, '# Hosts the collector stopped taking. Delete a line to let one back in.\n');

  const queue = await snapshotQueue(QUEUE_FILE);
  run.queue = queue.info;
  const blocklist = new Set(BLOCKLIST_FILES.flatMap((f) => [...loadDomainList(f)]));
  const todaysResults = readJson(RESULTS_FILE, { sites: [], results: [] });
  const { sites: SITES, skipped } = selectSites(queue.lines, {
    blocklist,
    quarantine: loadDomainList(QUARANTINE_FILE),
    ledger: readJson(LEDGER_FILE, {}),
    doneToday: new Set(todaysResults.sites.map((s) => s.site)),
  });
  run.counts.selected = SITES.length;
  run.counts.skipped = skipped;
  saveRun();
  log(`[collector] selected=${SITES.length} skipped=${JSON.stringify(skipped)}`);
  if (!SITES.length) { clearTimeout(watchdog); return finish(null); }

  const require = createRequire(path.join(PLAYWRIGHT_DIR, 'package.json'));
  run.playwright = require('playwright/package.json').version;
  const { chromium } = require('playwright');
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch({ headless: true });

  const results = todaysResults.results;
  const sites = todaysResults.sites;
  for (const home of SITES) {
    const gb = freeGb(OUT);
    if (gb < MIN_FREE_GB) { run.stopReason = `low_disk_mid_run: ${gb.toFixed(1)} GB < ${MIN_FREE_GB} GB`; log(`[collector] ${run.stopReason}`); break; }
    const { site, outcome } = await captureSite(browser, home, results);
    sites.push(site);
    writeJson(RESULTS_FILE, { sites, results });
    if (outcome.outcome === 'captured') {
      const ledger = readJson(LEDGER_FILE, {});
      ledger[outcome.host] = { capturedOn: TODAY, out: OUT, runId: RUN_ID };
      writeJson(LEDGER_FILE, ledger);
      run.counts.captured++;
    } else if (outcome.outcome === 'denied') run.counts.denied++;
    else run.counts.failed++;
    run.sites.push(outcome);
    saveRun();
    await sleep(DELAY_MS);
  }
  clearTimeout(watchdog);
  await browser.close();
  browser = null;
  finish(null);
}

process.on('exit', releaseLock);
main().catch((e) => {
  log('[collector] fatal', e.stack || String(e));
  if (!fs.existsSync(RUNS_DIR)) { console.error(e); process.exit(1); }
  stopAndExit(`error: ${e.message}`);
});
