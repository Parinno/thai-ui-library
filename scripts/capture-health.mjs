#!/usr/bin/env node
// Says whether the last day of capture needs a person (or an agent) to look at it.
// Reads only: which side is the library's writer, and while that is this machine, the collector's run records, the
// after-collector status file and launchd's last exit codes. The scheduled workflow has its own alert (SPEC.md).
//
//   node scripts/capture-health.mjs
//
// Prints one line per problem. Exit 0 when something needs attention, 1 when all is well.
// The exit codes are inverted on purpose: Orca runs this as an automation precheck and only wakes
// the agent when the precheck exits 0.
//
// Env: COLLECTOR_STATE_DIR (default ~/thai-ui-library-data/state)
//      DATA_SERVICE_STATE_DIR (default ~/thai-ui-library-data/data-service)
//      WINDOW_HOURS (default 24)
//      DATA_SERVICE_ENV_FILE (default ~/thai-ui-library-data/.env), the data service's B2 settings, to read writer.json
//      WRITER_WAIT_S (default 20), how long to wait for writer.json
//      LAUNCHD_LABEL_PREFIX (default com.parin.thai-ui-library.), so tests can point launchctl at fake jobs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadEnvFileFromEnv } from '../src/env-file.mjs';
import { MACHINE, WORKFLOW, writerOf } from '../src/writer.mjs';

const DATA = path.join(os.homedir(), 'thai-ui-library-data');
const STATE_DIR = process.env.COLLECTOR_STATE_DIR || path.join(DATA, 'state');
const SERVICE_DIR = process.env.DATA_SERVICE_STATE_DIR || path.join(DATA, 'data-service');
const WINDOW_MS = Number(process.env.WINDOW_HOURS || 24) * 3600_000;
const STUCK_MS = 30 * 60_000;
const MAX_FAILED_SHARE = 0.3;
const MIN_FREE_GB = 30;
const LABEL_PREFIX = process.env.LAUNCHD_LABEL_PREFIX || 'com.parin.thai-ui-library.';
const OK_EXIT_CODES = {
  collector: ['0', '2'],
  'collector-backfill': ['0', '2', '3'],
  'data-service-after-collector': ['0'],
  'seed-refresh': ['0'],
};

// Every failure here has to come back as a reason. A crash exits 1, which the automation reads as all well, so the
// storage module is imported inside the try: it needs an installed package. The automation also gives up after 60 s.
async function readWriter() {
  try {
    const { b2ConfigFromEnv, createB2Storage } = await import('../src/storage.mjs');
    loadEnvFileFromEnv({ DATA_SERVICE_ENV_FILE: process.env.DATA_SERVICE_ENV_FILE || path.join(DATA, '.env') });
    const config = b2ConfigFromEnv();
    if (!config) throw new Error('no Backblaze B2 settings');
    const waitSeconds = Number(process.env.WRITER_WAIT_S || 20);
    const writer = await Promise.race([
      writerOf(createB2Storage({ ...config, prefix: process.env.B2_PREFIX || 'published/' })),
      new Promise((_, reject) => setTimeout(() => reject(new Error(`no answer from storage in ${waitSeconds} s`)), waitSeconds * 1000)),
    ]);
    return { writer, reason: `writer.json says ${writer}` };
  } catch (error) {
    return { reason: error.message || error.code };
  }
}

const { writer, reason } = await readWriter();
if (writer === WORKFLOW) {
  console.log("all well: the workflow is the library's writer, so this machine's jobs are not judged");
  process.exit(1);
}
if (writer !== MACHINE) {
  console.log(`cannot tell which side publishes the library, so this machine's jobs were not judged: ${reason}`);
  process.exit(0);
}

const now = Date.now();
const problems = [];

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// Collector runs that started inside the window.
const runsDir = path.join(STATE_DIR, 'runs');
const runs = (fs.existsSync(runsDir) ? fs.readdirSync(runsDir) : [])
  .filter((f) => f.endsWith('.json'))
  .map((f) => readJson(path.join(runsDir, f)))
  .filter((r) => r && now - Date.parse(r.startedAt) < WINDOW_MS);

if (runs.length === 0) problems.push(`no collector run started in the last ${WINDOW_MS / 3600_000} h`);

for (const run of runs) {
  const id = run.runId;
  if (!run.endedAt) {
    if (now - Date.parse(run.heartbeatAt || run.startedAt) > STUCK_MS) problems.push(`${id}: no heartbeat for over 30 min and never ended`);
    continue;
  }
  const backfillHadNothingToDo = run.mode === 'backfill' && run.status === 'empty';
  if (!['success', 'partial'].includes(run.status) && !backfillHadNothingToDo) problems.push(`${id}: ended ${run.status}${run.stopReason ? ` (${run.stopReason})` : ''}`);
  const c = run.counts || {};
  const tried = c.selected || 0;
  const bad = (c.failed || 0) + (c.denied || 0);
  if (tried > 0 && bad / tried > MAX_FAILED_SHARE) problems.push(`${id}: ${bad} of ${tried} sites failed or were denied`);
  if (run.disk?.endGb != null && run.disk.endGb < MIN_FREE_GB) problems.push(`${id}: only ${run.disk.endGb} GB free on disk`);
}

// What the after-collector job made of those runs.
const service = readJson(path.join(SERVICE_DIR, 'after-collector.json'));
if (!service) problems.push('after-collector status file is missing');
for (const run of runs) {
  if (!run.endedAt || !['success', 'partial'].includes(run.status) || !(run.counts?.captured > 0)) continue;
  const entry = service?.runs?.[run.runId];
  const age = now - Date.parse(run.endedAt);
  if (!entry) {
    if (age > STUCK_MS) problems.push(`${run.runId}: ended ${Math.round(age / 60_000)} min ago and the after-collector has not picked it up`);
    continue;
  }
  if (entry.state !== 'done' && age > 2 * 3600_000) problems.push(`${run.runId}: after-collector state ${entry.state}${entry.lastError ? `: ${entry.lastError}` : ''}`);
  const s = entry.summary;
  if (s?.ingestErrors > 0) problems.push(`${run.runId}: ${s.ingestErrors} ingest errors`);
  if (s?.blur?.failed > 0) problems.push(`${run.runId}: ${s.blur.failed} Screens failed to cut`);
}

// launchd's view: a job that is loaded but last exited badly.
// The collector's exit 2 means a partial run, which the run records above already judge.
// Exit 3 means an empty run: normal for backfill once the backlog is drained, a problem for new.
for (const [job, okCodes] of Object.entries(OK_EXIT_CODES)) {
  let out;
  try { out = execFileSync('launchctl', ['print', `gui/${process.getuid()}/${LABEL_PREFIX}${job}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { continue; }
  const code = out.match(/last exit code = (\d+)/)?.[1];
  if (code && !okCodes.includes(code)) problems.push(`launchd ${job}: last exit code ${code}`);
}

for (const p of problems) console.log(p);
if (problems.length === 0) console.log(`all well: ${runs.length} collector run(s) in the window`);
process.exit(problems.length > 0 ? 0 : 1);
