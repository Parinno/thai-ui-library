// Picks up finished collector runs and feeds their capture folders through `data-service run`
// (ingest -> blur -> publish), with a lock, a status file and retries. Meant for launchd every few minutes;
// a tick with nothing new only reads a few JSON files.
//   node scripts/after-collector.mjs            one tick
//   node scripts/after-collector.mjs --status   print the status file
//   node scripts/after-collector.mjs --retry <runId>   clear a gave_up/retrying run so the next tick tries it now
// Env (names only; defaults in brackets), plus everything scripts/data-service.mjs reads (PUBLISHED_STORE required):
//   COLLECTOR_STATE_DIR      the collector's state folder, read only [~/thai-ui-library-data/state]
//   DATA_SERVICE_STATE_DIR   this script's lock, status and log [~/thai-ui-library-data/data-service]
// Blocklists and quarantine: the data service's defaults (or BLOCKLIST/QUARANTINE) plus the files the collector
// run itself used, so a host the collector skips is never published either.
// Exit codes: 0 tick finished (see status), 2 usage, 4 another tick holds the lock.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { classifyOutcome, planWork, recordOutcome, summarize } from '../src/after-collector.mjs';
import { collectorBusy, collectorRuns } from '../src/collector-state.mjs';
import { readJson, writeJsonAtomically } from '../src/json-file.mjs';
import { acquireLock, releaseLock } from '../src/pid-lock.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(os.homedir(), 'thai-ui-library-data');
const COLLECTOR_STATE_DIR = path.resolve(process.env.COLLECTOR_STATE_DIR || path.join(DATA_ROOT, 'state'));
const OWN_STATE_DIR = path.resolve(process.env.DATA_SERVICE_STATE_DIR || path.join(DATA_ROOT, 'data-service'));
const STATUS_FILE = path.join(OWN_STATE_DIR, 'after-collector.json');
const LOCK_FILE = path.join(OWN_STATE_DIR, 'after-collector.lock');
const LOG_FILE = path.join(OWN_STATE_DIR, 'after-collector.log');
const KNOWN_SHOTS = (process.env.KNOWN_SHOTS || path.join(DATA_ROOT, 'captures/dry-run-20261106/shots')).split(',');
const DEFAULT_BLOCKLIST = process.env.BLOCKLIST ? process.env.BLOCKLIST.split(',') : [path.join(REPO_ROOT, 'data/blocklist.txt')];
const DEFAULT_QUARANTINE = process.env.QUARANTINE ? process.env.QUARANTINE.split(',') : [path.join(REPO_ROOT, 'data/quarantine.txt')];

const { values } = parseArgs({ options: { status: { type: 'boolean' }, retry: { type: 'string' } } });
const emptyStatus = () => ({ collectorStateDir: COLLECTOR_STATE_DIR, runs: {}, lastTick: null });
const loadStatus = () => ({ ...emptyStatus(), ...readJson(STATUS_FILE, {}) });

function log(line) {
  const text = `${new Date().toISOString()} ${line}`;
  console.log(text);
  fs.mkdirSync(OWN_STATE_DIR, { recursive: true });
  fs.appendFileSync(LOG_FILE, `${text}\n`);
}

if (values.status) {
  console.log(JSON.stringify(loadStatus(), null, 1));
  process.exit(0);
}
if (!process.env.PUBLISHED_STORE) {
  console.error('[after-collector] set PUBLISHED_STORE to the staging directory new images are written to');
  process.exit(2);
}
if (!acquireLock(LOCK_FILE, { startedAt: new Date().toISOString() }).ok) {
  console.error('[after-collector] another tick holds the lock');
  process.exit(4);
}

function dataServiceRun(folder) {
  const env = {
    ...process.env,
    BLOCKLIST: [...DEFAULT_BLOCKLIST, ...folder.blocklists].join(','),
    QUARANTINE: [...DEFAULT_QUARANTINE, ...folder.quarantine].join(','),
  };
  const args = [path.join(REPO_ROOT, 'scripts/data-service.mjs'), 'run', folder.out, '--name', folder.name];
  return new Promise((resolve) => {
    execFile(process.execPath, args, { cwd: REPO_ROOT, env, timeout: 60 * 60_000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      let report = null;
      try { report = JSON.parse(stdout); } catch {}
      const exitCode = error ? (typeof error.code === 'number' ? error.code : -1) : 0;
      resolve({ exitCode, report, stderr: String(stderr).trim().split('\n').slice(-3).join(' | ') });
    });
  });
}

try {
  const status = loadStatus();
  if (values.retry) {
    const entry = status.runs[values.retry];
    if (!entry) {
      console.error(`[after-collector] no status for run ${values.retry}`);
      process.exitCode = 2;
    } else {
      status.runs[values.retry] = { ...entry, state: 'retrying', attempts: 0, nextTryAt: null };
      writeJsonAtomically(STATUS_FILE, status);
      log(`[after-collector] run ${values.retry} cleared for the next tick`);
    }
  } else {
    const now = new Date();
    const busy = collectorBusy(COLLECTOR_STATE_DIR);
    const { work, waiting, notes } = planWork({ runs: collectorRuns(COLLECTOR_STATE_DIR), status, now, busy, excludedShotFolders: KNOWN_SHOTS });
    for (const note of notes) {
      status.runs[note.runId] = { ...status.runs[note.runId], state: note.state, lastNote: note.reason, finishedAt: now.toISOString() };
    }
    if (waiting.length) log(`[after-collector] collector run ${busy.runId ?? '?'} holds its lock; ${waiting.length} finished run(s) wait for the next tick`);
    for (const folder of work) {
      log(`[after-collector] run ${folder.out} as ${folder.name} for ${folder.runIds.join(', ')}`);
      const { exitCode, report, stderr } = await dataServiceRun(folder);
      const outcome = classifyOutcome({ exitCode, report });
      const summary = summarize(report);
      recordOutcome(status, folder.runIds, outcome, { now: new Date(), summary, out: folder.out, name: folder.name });
      log(`[after-collector] ${outcome.result} exit=${exitCode}${outcome.reason ? ` (${outcome.reason})` : ''}${summary ? ` ${JSON.stringify(summary)}` : ''}${exitCode && stderr ? ` stderr: ${stderr}` : ''}`);
      writeJsonAtomically(STATUS_FILE, status);
    }
    status.lastTick = { at: now.toISOString(), collectorStateFound: fs.existsSync(path.join(COLLECTOR_STATE_DIR, 'runs')), processed: work.length, waiting: waiting.length, collectorBusy: Boolean(busy) };
    writeJsonAtomically(STATUS_FILE, status);
  }
} finally {
  releaseLock(LOCK_FILE);
}
