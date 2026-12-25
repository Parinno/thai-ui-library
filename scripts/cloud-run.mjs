// The daily capture on GitHub Actions (.github/workflows/capture.yml), and the one-time handover to it (ADR 0011).
//   node scripts/cloud-run.mjs gate       decide whether this run does anything (writes run=true|false to GITHUB_OUTPUT)
//   node scripts/cloud-run.mjs run        load state, capture, cut, publish, save state
//   node scripts/cloud-run.mjs alert      comment on the health issue when nothing new was published for 48 hours
//   node scripts/cloud-run.mjs handover [--dry-run] [--replace]   on the machine that has the capture data: check its
//                                         database can rebuild the live library, then save its state to the bucket
//   node scripts/cloud-run.mjs handover --trial-queue <file>      start an empty trial under B2_ROOT=trial/
//   node scripts/cloud-run.mjs fetch-state <folder>   download the set that goes with the live library; reads only
//   node scripts/cloud-run.mjs give-back <folder>     the same, once no run is left that could still write
//   node scripts/cloud-run.mjs resume-machine   after restoring that download: check it, then make the machine the writer
//   node scripts/cloud-run.mjs trial-allowance        with B2_ROOT=trial/ and the bucket's key: let trial runs write
// handover makes the workflow the writer and resume-machine the machine; in between, neither writes (src/writer.mjs).
// Env: the five B2_* settings (or DATA_SERVICE_ENV_FILE), B2_ROOT ('' for production, 'trial/' for a trial),
//   PG_CONTAINER (the Postgres container pg_dump and pg_restore run in), DATABASE_URL, CLOUD_WORK (scratch folder),
//   DATA_ROOT (handover only) [~/thai-ui-library-data], PUBLISHED_STORE (resume-machine),
//   CLOUD_KEEP (run: folder for captures that could not be published, for the workflow to keep),
//   FORCE=1, CAPTURE_LIMIT [12], CAPTURE_DEEPEN [off] (on: add pages to sites already held), CAPTURE_CONCURRENCY [1] (sites captured at once, up to 3), CAPTURE_MINUTES [36] (new sites and
//   added pages together), FAIL_FOR_DRILL=1, UNLISTED_NAMES_FILE (where run writes the names with no line),
//   GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_API_URL, ALERT_ISSUE [73], ALERT_AFTER_HOURS [48].
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { ALERT_MARKER, STORAGE_WARN_MARKER, TRIAL_ALERT_MARKER, TRIAL_ALLOWANCE_DAYS, TRIAL_ALLOWANCE_KEY, TRIAL_LIMIT_BYTES, FREE_TIER_LIMIT_BYTES, STORAGE_WARN_BYTES, backfillMinutes, hasTrialHeadroom, alertDue, collectorEnv, describeCollectorRun, forgetFailedHosts, forgetFailedHostsAsBefore, hoursSince, minutesOfJobs, seedRefreshDue, skipReason, storageWarningDue, minutesSpentToday, bangkokDay, CAPTURE_DAY_KEY, LEGACY_BACKFILL_MINUTES, CAPTURE_MINUTES, MIN_BACKFILL_MINUTES, WATCHDOG_GRACE_MINUTES } from '../src/cloud-gates.mjs';
import { countDownloads, describeDownloads } from '../src/download-tally.mjs';
import { downloadKept, keptFits, keptName, newestKept, packKept, rejectedName, unpackKept } from '../src/kept-captures.mjs';
import { writeUnlistedReport } from '../src/unlisted-names.mjs';
import { MACHINE, MACHINE_LOCK, SWITCHING, WORKFLOW, assertWriter, setWriter, unclaimedWriter, writerOf } from '../src/writer.mjs';
import { runScript } from '../src/run-script.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoFile = (name) => path.join(REPO, name);
const env = process.env;
const ROOT = env.B2_ROOT ?? '';
const UNCLAIMED = unclaimedWriter(ROOT);
const SEED_REFRESH_LIMIT_MIN = 15; // the job has 90 minutes, and the capture after it takes up to 52
const LABELS = ['collector', 'collector-backfill', 'seed-refresh', 'data-service-after-collector'].map((name) => `com.parin.thai-ui-library.${name}`);

const log = (line) => console.log(`[cloud-run] ${line}`);
// What this process read from the bucket, by key (issue #84: Backblaze caps a day's downloads).
const downloads = new Map();
function summary(line) {
  log(line);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `- ${line}\n`);
}

// Imported on use: `alert` has to work even when installing the packages failed.
async function stores() {
  const { b2ConfigFromEnv, createB2Storage } = await import('../src/storage.mjs');
  const { loadEnvFileFromEnv } = await import('../src/env-file.mjs');
  loadEnvFileFromEnv();
  if (ROOT !== '' && ROOT !== 'trial/') throw new Error(`B2_ROOT must be empty or trial/, got ${ROOT}`);
  // A run of any other branch is a trial. It must never reach the live prefixes, whatever its settings say.
  if (env.GITHUB_REF && env.GITHUB_REF !== 'refs/heads/main' && ROOT !== 'trial/') throw new Error('a run of a branch other than main writes only under trial/');
  const config = b2ConfigFromEnv();
  if (!config) throw new Error('set the B2_* settings');
  const at = (prefix) => countDownloads(createB2Storage({ ...config, prefix: `${ROOT}${prefix}`, sizePrefix: ROOT }), downloads, prefix);
  const state = at('state/');
  // `allowance` is the one handle that writes without an allowance, for the command that grants it.
  return { state: whileAllowed(state, state), published: whileAllowed(at('published/'), state), allowance: state, limitBytes: ROOT ? TRIAL_LIMIT_BYTES : FREE_TIER_LIMIT_BYTES };
}

async function github(route, options = {}) {
  const response = await fetch(`${env.GITHUB_API_URL || 'https://api.github.com'}/repos/${env.GITHUB_REPOSITORY}${route}`, {
    ...options,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${env.GITHUB_TOKEN}`, 'User-Agent': 'capture-workflow' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${route}`);
  return response.json();
}

async function paged(route, key) {
  const all = [];
  for (let page = 1; ; page++) {
    const body = await github(`${route}${route.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    all.push(...body[key]);
    if (all.length >= body.total_count || !body[key].length) return all;
  }
}

// Every workflow's jobs, since the free minutes are the repository's. One request for each run of the month.
async function minutesThisMonth(now) {
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  // A run can be re-run for 30 days, so one created up to 31 days before the month can still bill attempts in it.
  const since = new Date(month.getTime() - 31 * 86_400_000).toISOString().slice(0, 10);
  const jobs = [];
  for (const run of await paged(`/actions/runs?created=%3E%3D${since}`, 'workflow_runs')) {
    // filter=all keeps the jobs of a re-run's earlier attempts, which were billed too.
    if (Date.parse(run.updated_at) >= month.getTime()) jobs.push(...await paged(`/actions/runs/${run.id}/jobs?filter=all`, 'jobs'));
  }
  return minutesOfJobs(jobs, { currentRunId: env.GITHUB_RUN_ID, currentAttempt: Number(env.GITHUB_RUN_ATTEMPT || 1), now, since: month });
}

async function trialAllowed(state, now) {
  if (ROOT !== 'trial/') return true;
  const object = await state.getObject(TRIAL_ALLOWANCE_KEY);
  return Boolean(object) && Date.parse(JSON.parse(object.bytes.toString('utf8')).until) > now.getTime();
}
const NO_ALLOWANCE = 'no verified storage headroom for a trial; run trial-allowance with a key that sees the whole bucket';

// Asked again before every write of a trial, which may outlive the allowance it started under.
function whileAllowed(store, state) {
  if (ROOT !== 'trial/') return store;
  return {
    ...store,
    async put(...args) {
      if (!await trialAllowed(state, new Date())) throw new Error(NO_ALLOWANCE);
      return store.put(...args);
    },
  };
}

async function gate() {
  const { readPointer } = await import('../src/cloud-state.mjs');
  const { state, published, limitBytes } = await stores();
  const now = new Date();
  // No count, no run: a failure here stops the job before it spends anything more.
  const minutes = await minutesThisMonth(now);
  const allowed = await trialAllowed(state, now);
  const pointer = allowed ? await readPointer(state) : null;
  const bucketBytes = allowed ? await published.bucketBytes() : null;
  const reason = allowed ? skipReason({
    pointer, minutes, bucketBytes, now, force: env.FORCE === '1', limitBytes: limitBytes,
    writer: await writerOf(published, UNCLAIMED),
  }) : NO_ALLOWANCE;
  summary(`${reason ? `skipped: ${reason}` : 'running'}; ${minutes} workflow minutes used this month before this run`);
  if (ROOT === '' && bucketBytes !== null) await warnAboutStorage(bucketBytes, now);
  log(describeDownloads(downloads));
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `run=${reason ? 'false' : 'true'}\n`);
}

// At STORAGE_WARN_BYTES, once a day, on the health issue. The run goes on until the stop; a failed comment changes nothing.
async function warnAboutStorage(bucketBytes, now) {
  try {
    if (bucketBytes < STORAGE_WARN_BYTES) return;
    const issue = env.ALERT_ISSUE || '73';
    const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
    const comments = await github(`/issues/${issue}/comments?since=${since}&per_page=100`);
    if (!storageWarningDue({ bucketBytes, comments, now })) return;
    const gb = (bytes) => (bytes / 1e9).toFixed(1);
    await github(`/issues/${issue}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: `${STORAGE_WARN_MARKER}\nThe bucket holds ${gb(bucketBytes)} GB. Warning at ${gb(STORAGE_WARN_BYTES)} GB; the capture stops at 9 GiB (${gb(FREE_TIER_LIMIT_BYTES)} GB), short of the free tier's limit, so nothing is charged. More room is a paid plan; fewer pages per site is a setting.` }),
    });
    summary(`commented on issue ${issue}: the bucket holds ${gb(bucketBytes)} GB`);
  } catch (error) {
    summary(`could not warn about storage: ${error.message}`);
  }
}

// pg_dump and pg_restore must match the server's major version, so they run inside its container.
function postgres(args, { input, output }) {
  if (!env.PG_CONTAINER) throw new Error('set PG_CONTAINER to the Postgres container');
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['exec', '-i', env.PG_CONTAINER, ...args], {
      stdio: [input ? fs.openSync(input, 'r') : 'ignore', output ? fs.openSync(output, 'w') : 'inherit', 'inherit'],
    });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${args[0]} exited ${code}`))));
  });
}

const dumpDatabase = (file) => postgres(['pg_dump', '-U', 'thai_ui', '-d', 'thai_ui', '--format=custom', '--no-owner'], { output: file });
const restoreDatabase = (file, name = 'thai_ui') => postgres(['pg_restore', '-U', 'thai_ui', '-d', name, '--no-owner', '--exit-on-error'], { input: file });

async function packFiles(from, to) {
  const wanted = ['seed/queue.jsonl', 'state'];
  const missing = wanted.filter((name) => !fs.existsSync(path.join(from, name)));
  if (missing.length) throw new Error(`${from} has no ${missing.join(' or ')}; the state would be incomplete`);
  await promisify(execFile)('tar', ['-czf', to, '--exclude=*.log', '--exclude=*.lock', '--exclude=*.tmp', '-C', from, ...wanted], {
    env: { ...env, COPYFILE_DISABLE: '1' },
  });
  return fs.readFileSync(to);
}

function readRuns(stateDir) {
  const dir = path.join(stateDir, 'runs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((file) => file.endsWith('.json')).map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')));
}

async function capture(work, startedAt, state) {
  const out = path.join(work, 'captures', new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10));
  // Adding pages to sites already held writes to the live library in a new way, so merging this code does not start it: it needs
  // the owner's recorded yes, which the crew follows by setting CAPTURE_DEEPEN=on. Until then the scheduled run does what it did
  // before: no day marker, new sites for up to 40 minutes, then a backfill of 3 rounds a site for up to 12.
  // A trial branch always deepens.
  if (env.CAPTURE_DEEPEN !== 'on') return captureAsBefore(work, startedAt, out);
  const concurrency = Math.min(3, Math.max(1, Number(env.CAPTURE_CONCURRENCY || 1) || 1));
  // The day's capture time is one budget: runs earlier today took their share, and the new-site and backfill phases split the rest.
  const budget = Number(env.CAPTURE_MINUTES || CAPTURE_MINUTES);
  // Kept in the bucket and written before the capture starts, so a slot whose state was never saved still counts against the day.
  const now = new Date();
  const marker = await state.getObject(CAPTURE_DAY_KEY);
  const spent = minutesSpentToday(marker && JSON.parse(marker.bytes.toString('utf8')), now);
  const left = Math.floor(budget - spent);
  if (left < MIN_BACKFILL_MINUTES) {
    summary(`${left} of today's ${budget} capture minutes are left, too few to open a browser; nothing was captured`);
    return out;
  }
  const day = bangkokDay(now);
  const mark = (minutes) => state.put(CAPTURE_DAY_KEY, Buffer.from(JSON.stringify({ day, minutes })), 'application/json');
  await mark(spent + left);
  const captureStartedAt = Date.now();
  try {
    return await captureWithin(work, startedAt, { out, left, concurrency });
  } finally {
    // best effort: when this fails the whole share stays counted
    await mark(spent + (Date.now() - captureStartedAt) / 60_000).catch(() => {});
  }
}

// The shots a capture folder holds, by file name, with the address each ended on.
function shotsOf(out) {
  const file = path.join(out, 'results.json');
  if (!fs.existsSync(file)) return new Map();
  const { results = [] } = JSON.parse(fs.readFileSync(file, 'utf8'));
  return new Map(results.filter((r) => ['ok', 'clipped'].includes(r.shot) && r.pageKind).map((r) => [`${r.site}__${r.pageKind}__${r.viewport}.jpg`, r.finalUrl ?? r.url]));
}

const readRunsSince = (work, mode, since) => readRuns(path.join(work, 'state')).filter((run) => run.mode === mode && Date.parse(run.startedAt) >= since);

// Nothing from many sites means the runner is at fault, not the sites: saving this state would list them all as refusing.
function newSitesTaken(fresh) {
  const taken = fresh.reduce((sum, run) => sum + run.counts.captured, 0);
  const selected = fresh.reduce((sum, run) => sum + run.counts.selected, 0);
  if (!fresh.length || (taken === 0 && (selected >= 5 || fresh.some((run) => run.stopReason)))) {
    throw new Error(`the capture took none of ${selected} sites; nothing was saved`);
  }
  summary(`new sites captured: ${taken} of ${selected}`);
  return taken;
}

async function captureAsBefore(work, startedAt, out) {
  const collect = (mode, limit, watchdogMin) => runScript([repoFile('collector/collect.mjs')], {
    cwd: REPO,
    env: { ...env, ...collectorEnv({ repo: REPO, work, out, mode, limit, watchdogMin }), COLLECTOR_VERSION: env.GITHUB_SHA ?? '' },
  });
  const limit = Number(env.CAPTURE_LIMIT || 12);
  await collect('new', limit, 40);
  newSitesTaken(readRunsSince(work, 'new', startedAt));
  await collect('backfill', limit, LEGACY_BACKFILL_MINUTES);
  return out;
}

async function captureWithin(work, startedAt, { out, left, concurrency }) {
  const collect = (mode, limit, deadlineAt) => runScript([repoFile('collector/collect.mjs')], {
    cwd: REPO,
    env: { ...env, ...collectorEnv({ repo: REPO, work, out, mode, limit, deadlineAt, watchdogMin: left + WATCHDOG_GRACE_MINUTES, concurrency, deepen: true }), COLLECTOR_VERSION: env.GITHUB_SHA ?? '' },
  });
  const limit = Number(env.CAPTURE_LIMIT || 12);
  const newStartedAt = Date.now();
  // one end for the whole capture: the new sites' phase and the backfill count their time from here, setup included
  const captureEndsAt = newStartedAt + left * 60_000;
  await collect('new', limit, captureEndsAt);
  newSitesTaken(readRunsSince(work, 'new', startedAt));
  for (const run of readRunsSince(work, 'new', startedAt)) summary(describeCollectorRun(run));
  // The day's capture time is the same as before. Whatever the new sites did not use adds pages to the sites already held.
  const minutes = backfillMinutes((Date.now() - newStartedAt) / 60_000, left);
  if (!minutes) {
    summary('no time left after the new sites to add pages to older ones');
    return out;
  }
  // The collector's cap of 50 sites is the most a run can take; the clock ends the run long before it for any one site's round of 10 pages.
  const backfillStartedAt = Date.now();
  await collect('backfill', 50, captureEndsAt);
  for (const run of readRunsSince(work, 'backfill', backfillStartedAt)) summary(describeCollectorRun(run));
  return out;
}

// What an earlier run captured from the state `base` and could not publish. A failure to fetch it ends the run:
// publishing something newer first would leave those captures behind for good.
async function takeKept(work, base) {
  if (!env.GITHUB_REPOSITORY) return null;
  const branch = (env.GITHUB_REF ?? '').replace('refs/heads/', '');
  const artifacts = await paged('/actions/artifacts', 'artifacts');
  const usable = (name) => newestKept(artifacts, { name, branch });
  const found = usable(keptName(ROOT, base));
  if (!found) return null;
  // marked by a run that met a refusal these captures would meet every time
  if (usable(rejectedName(ROOT, found.id))) {
    log(`kept captures of artifact ${found.id} were refused for good; they are left out`);
    return null;
  }
  const file = await downloadKept({ api: env.GITHUB_API_URL, repository: env.GITHUB_REPOSITORY, token: env.GITHUB_TOKEN, id: found.id, folder: work });
  const kept = await unpackKept({ file, work, base });
  return kept && { ...kept, id: found.id };
}

const output = (line) => env.GITHUB_OUTPUT && fs.appendFileSync(env.GITHUB_OUTPUT, `${line}\n`);

// Failing to keep them must not hide why the run failed.
async function keep(work, out, { base, seedRefreshedAt }) {
  if (!env.CLOUD_KEEP || !fs.existsSync(path.join(out, 'results.json'))) return;
  try {
    const file = await packKept({ work, out, base, seedRefreshedAt, folder: env.CLOUD_KEEP });
    const size = fs.statSync(file).size;
    if (!keptFits(await paged('/actions/artifacts', 'artifacts'), size, ROOT)) {
      fs.rmSync(file);
      return summary(`the captures were not kept: ${size} bytes do not fit in the free artifact storage left for them`);
    }
    output(`kept=${keptName(ROOT, base)}.${env.GITHUB_RUN_ATTEMPT || 1}`);
    summary(`kept the captures for the next run (${size} bytes)`);
  } catch (error) {
    summary(`the captures could not be kept: ${error.message}`);
  }
}

// The workflow uploads this mark, so that later runs capture again instead of repeating the refusal.
async function reject(id) {
  if (!env.CLOUD_KEEP) return;
  try {
    fs.mkdirSync(env.CLOUD_KEEP, { recursive: true });
    const file = path.join(env.CLOUD_KEEP, 'rejected.txt');
    fs.writeFileSync(file, `${id}\n`);
    // Without the mark, later runs repeat the refusal until the captures expire. A charge would be worse.
    if (!keptFits(await paged('/actions/artifacts', 'artifacts'), fs.statSync(file).size, ROOT, 0)) {
      return summary('the kept captures can never be published, but no free artifact storage is left to mark them');
    }
    output(`rejected=${rejectedName(ROOT, id)}`);
    summary('the kept captures can never be published; a later run captures again');
  } catch (error) {
    summary(`the kept captures could not be marked: ${error.message}`);
  }
}

// A refusal that the same captures would meet again, so they are not kept.
const refusal = (message) => Object.assign(new Error(message), { recurs: true });

async function cutAndPublishLocally(work, out) {
  const stateDir = path.join(work, 'state');
  const child = await promisify(execFile)(process.execPath, [repoFile('scripts/data-service.mjs'), 'run', out, '--no-upload', '--limit', '5000'], {
    cwd: REPO,
    maxBuffer: 256 * 1024 * 1024,
    env: {
      ...env,
      B2_PREFIX: `${ROOT}published/`,
      PUBLISHED_STORE: path.join(work, 'staging'),
      STORAGE_DIR: path.join(work, 'storage'),
      PUBLISHER_DIR: REPO,
      PUBLISHER_PYTHON: env.PUBLISHER_PYTHON || 'python3',
      KNOWN_SHOTS: path.join(work, 'no-known-shots'),
      COLLECTOR_STATE_DIR: stateDir,
      DATA_SERVICE_STATE_DIR: path.join(work, 'data-service'),
      BLOCKLIST: repoFile('data/blocklist.txt'),
      QUARANTINE: [repoFile('data/quarantine.txt'), path.join(stateDir, 'quarantine.txt')].join(','),
    },
  }).then(({ stdout, stderr }) => ({ code: 0, stdout, stderr }), (error) => ({ code: error.code, stdout: error.stdout, stderr: error.stderr }));
  process.stderr.write(child.stderr ?? '');
  let report = null;
  try { report = JSON.parse(child.stdout); } catch {}
  const { classifyOutcome, summarize } = await import('../src/after-collector.mjs');
  // A shot that cannot be ingested or cut is reported and left out; the rest is still published.
  const usable = report?.publish && !report.publish.error && !report.blur?.stillPending;
  const outcome = classifyOutcome({ exitCode: child.code, report });
  if (outcome.result !== 'done' && !usable) throw new Error(`the data service failed: ${outcome.reason}`);
  // Saving state after most cuts failed would mark those sites as captured with nothing to show for them.
  if (report.blur?.failed > report.blur?.done) throw refusal(`${report.blur.failed} of ${report.blur.pending} images could not be cut; nothing was published`);
  summary(`data service: ${JSON.stringify(summarize(report))}`);
  return report;
}

async function run() {
  // A drill's zero threshold and comment belong to the trial, never to the live alert.
  if (env.FAIL_FOR_DRILL === '1' && ROOT !== 'trial/') throw new Error('a drill runs only under trial/');
  if (env.FAIL_FOR_DRILL === '1') {
    // The alert step comments for a drill only when the run got this far, not when setting it up failed.
    if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, 'drill=reached\n');
    throw new Error('failing on purpose to check the alert');
  }
  // A change of writer waits for the runs GitHub lists, so a live run anywhere else would go unseen.
  if (ROOT === '' && env.GITHUB_ACTIONS !== 'true') throw new Error('a live run happens only in the Capture workflow');
  const cloud = await import('../src/cloud-state.mjs');
  const { loadDomainList } = await import('../src/capture-ingest.mjs');
  const { applySchema } = await import('../db/apply-schema.mjs');
  const { state, published, limitBytes } = await stores();
  const startedAt = Date.now();
  const parent = path.resolve(env.CLOUD_WORK || env.RUNNER_TEMP || os.tmpdir());
  fs.mkdirSync(parent, { recursive: true });
  const work = fs.mkdtempSync(path.join(parent, 'capture-'));
  try {
    await runIn(work, { cloud, loadDomainList, applySchema, state, published, limitBytes, startedAt });
  } finally {
    summary(describeDownloads(downloads));
    fs.rmSync(work, { recursive: true, force: true });
  }
}

async function runIn(work, { cloud, loadDomainList, applySchema, state, published, limitBytes, startedAt }) {
  // Checked before anything is spent; commitRun checks again before it writes.
  await assertWriter(published, WORKFLOW, UNCLAIMED);
  if (!await trialAllowed(state, new Date())) throw new Error(NO_ALLOWANCE);
  const loaded = await cloud.loadState({ state, published, unclaimed: UNCLAIMED });
  if (!loaded) return summary('no state has been handed over yet; nothing to do');
  const { pointer, libraryMd5 } = loaded;
  summary(`loaded state ${pointer.set}${loaded.recovered ? ' (recovered from a run that stopped before moving the pointer)' : ''}`);
  const leftovers = await cloud.clearTrialLeftovers(published, { root: ROOT, libraryMd5 });
  if (leftovers) summary(`removed ${leftovers} files an unfinished trial left`);
  const liveBytes = libraryMd5 ? await published.get('library.json') : null;
  const live = liveBytes ? JSON.parse(liveBytes.toString('utf8')) : null;
  // The data service reads the staged library.json before it asks the bucket for the live one. Handing it the bytes just
  // downloaded (when they are the ones the pointer names) keeps the daily download to one copy of the library.
  const liveStaged = liveBytes && cloud.libraryMd5Of(liveBytes) === libraryMd5;
  if (liveStaged) {
    fs.mkdirSync(path.join(work, 'staging'), { recursive: true });
    fs.writeFileSync(path.join(work, 'staging/library.json'), liveBytes);
  }

  const filesArchive = path.join(work, 'previous-files.tar.gz');
  fs.writeFileSync(filesArchive, await state.get(`sets/${pointer.set}/${cloud.SET_FILES.files}`));
  await promisify(execFile)('tar', ['-xzf', filesArchive, '-C', work]);
  const dump = await state.getObject(`sets/${pointer.set}/${cloud.SET_FILES.database}`);
  if (dump) {
    fs.writeFileSync(path.join(work, 'previous.dump'), dump.bytes);
    await restoreDatabase(path.join(work, 'previous.dump'));
  } else if (live) {
    throw new Error(`state ${pointer.set} has no database, but a library is published`);
  }
  await applySchema(env.DATABASE_URL);

  const ledgerFile = path.join(work, 'state/captured-hosts.json');
  const readLedger = () => (fs.existsSync(ledgerFile) ? JSON.parse(fs.readFileSync(ledgerFile, 'utf8')) : {});
  const ledgerBefore = readLedger();

  let { seedRefreshedAt } = pointer;
  let out;
  // Publishing kept captures is all such a run does, so one slot never publishes twice.
  const kept = await takeKept(work, pointer.set);
  if (kept) {
    ({ out, seedRefreshedAt } = kept);
    summary('publishing the captures an earlier run kept; no site is captured again');
  } else {
    if (ROOT === '' && seedRefreshDue(seedRefreshedAt, new Date())) {
      const signal = AbortSignal.timeout(SEED_REFRESH_LIMIT_MIN * 60_000);
      const code = await runScript([repoFile('scripts/refresh-seed-queue.mjs'),
        '--queue', path.join(work, 'seed/queue.jsonl'),
        '--blocklist', repoFile('data/blocklist.txt'),
        '--seeds', repoFile('data/seed/clusters.jsonl'),
        '--overrides', repoFile('data/seed/category-overrides.txt'),
        '--crux-dir', path.join(work, 'crux'),
      ], { cwd: REPO, signal });
      if (code === 0) seedRefreshedAt = new Date().toISOString();
      const failure = signal.aborted ? `stopped after ${SEED_REFRESH_LIMIT_MIN} minutes` : `exit ${code}`;
      summary(code === 0 ? 'weekly search for new sites done' : `weekly search for new sites failed (${failure}); it is tried again next run`);
    }
    out = await capture(work, startedAt, state);
  }

  let manifest;
  let uploaded;
  // The library this run published, for the weekly name read (docs/agents/weekly-names.md).
  let publishedLibrary = null;
  let publishedMd5 = libraryMd5;
  try {
    const staged = path.join(work, 'staging/library.json');
    const report = fs.existsSync(path.join(out, 'results.json')) ? await cutAndPublishLocally(work, out) : null;

    // With deepening off, as before: a shot is unrecorded only when ingest failed on it. With it on, a shot the library did not
    // take also counts: its image is already held (same bytes) or its file was missing, so the page earns no part of the free 10.
    const deepening = env.CAPTURE_DEEPEN === 'on';
    const notTaken = (shot) => shot.reason?.startsWith('same bytes') || shot.reason === 'shot file missing';
    const unrecorded = (report?.ingest ?? []).flatMap((part) => [...part.errors.map((error) => error.file), ...(deepening ? part.skipped.filter(notTaken).map((shot) => shot.file) : [])]);
    if (unrecorded.length) {
      fs.writeFileSync(ledgerFile, `${JSON.stringify(deepening ? forgetFailedHosts(readLedger(), ledgerBefore, unrecorded, shotsOf(out)) : forgetFailedHostsAsBefore(readLedger(), ledgerBefore, unrecorded), null, 1)}\n`);
      summary(`${unrecorded.length} shots could not be recorded; their sites are taken again later`);
    }

    const files = await packFiles(work, path.join(work, 'files.tar.gz'));
    const databaseFile = path.join(work, 'database.dump');
    await dumpDatabase(databaseFile);
    // the staged file is the live library until the data service writes another over it
    const publishedHere = fs.existsSync(staged) && cloud.libraryMd5Of(fs.readFileSync(staged)) !== libraryMd5;
    const next = publishedHere ? JSON.parse(fs.readFileSync(staged, 'utf8')) : null;
    const problem = next && cloud.lossProblem(live, next, loadDomainList([repoFile('data/blocklist.txt')]));
    if (problem) throw refusal(`refusing to publish: ${problem}. Nothing was written.`);

    publishedLibrary = next ?? live;
    if (next) publishedMd5 = cloud.libraryMd5Of(fs.readFileSync(staged));
    manifest = cloud.manifestOf({
      id: cloud.setIdOf(new Date(), env.GITHUB_RUN_ID || process.pid),
      libraryMd5: next ? cloud.libraryMd5Of(fs.readFileSync(staged)) : libraryMd5,
      publishedAt: report?.blur?.done > 0 ? new Date().toISOString() : pointer.publishedAt,
      seedRefreshedAt,
      library: next ?? live,
    });
    uploaded = await cloud.commitRun({
      state, published, libraryMd5, manifest, files, limitBytes: limitBytes, unclaimed: UNCLAIMED,
      database: fs.readFileSync(databaseFile),
      storeDir: next ? path.join(work, 'staging') : null,
    });
  } catch (error) {
    // Captures that were already kept are still there for the next run.
    if (!kept && !error.recurs) await keep(work, out, { base: pointer.set, seedRefreshedAt });
    if (kept && error.recurs) await reject(kept.id);
    throw error;
  }
  summary(uploaded
    ? `uploaded ${uploaded.imagesUploaded} images; the library has ${manifest.products} products and ${manifest.screens} screens`
    : 'nothing was captured, so the library was left as it is');
  // The run is already published and saved here, so a failed tidy-up must not report it as failed.
  try {
    const pruned = await cloud.pruneSets(state);
    summary(`saved state ${manifest.id}${pruned.length ? `; removed ${pruned.length} old state sets` : ''}`);
  } catch (error) {
    summary(`saved state ${manifest.id}; old state sets could not be removed: ${error.message}`);
  }
  // After the publish, for the weekly name read (docs/agents/weekly-names.md). Its failure is only reported.
  const names = env.UNLISTED_NAMES_FILE && publishedLibrary ? writeUnlistedReport(env.UNLISTED_NAMES_FILE, publishedLibrary, {
    libraryMd5: publishedMd5, generatedAt: publishedLibrary.generatedAt,
  }) : null;
  if (names?.written) summary('names with no line written for the weekly name read');
  if (names && !names.written) summary(`names with no line could not be written: ${names.error}`);
}

async function alert() {
  const now = new Date();
  let publishedAt = null;
  try {
    const { readPointer } = await import('../src/cloud-state.mjs');
    const pointer = await readPointer((await stores()).state);
    if (!pointer) return log('no state handed over yet; no alert');
    ({ publishedAt } = pointer);
  } catch (error) {
    if (env.RUN_FAILED !== '1') throw error;
    log(`could not read the saved state: ${error.message}`);
  }
  const issue = env.ALERT_ISSUE || '73';
  const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  const comments = await github(`/issues/${issue}/comments?since=${since}&per_page=100`);
  const marker = ROOT ? TRIAL_ALERT_MARKER : ALERT_MARKER;
  if (!alertDue({ publishedAt, comments, now, marker, afterHours: Number(env.ALERT_AFTER_HOURS ?? 48) })) return log('no alert due');
  const age = publishedAt
    ? `Nothing new has been published for ${Math.floor(hoursSince(publishedAt, now))} hours.`
    : 'The saved capture state could not be read, so the last publish is unknown.';
  const runUrl = `https://github.com/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`;
  await github(`/issues/${issue}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body: `${marker}\n${ROOT ? 'Trial: ' : ''}${age} See the [latest capture run](${runUrl}).` }),
  });
  summary(`commented on issue ${issue}`);
}

// ---------- handover, run by a person's machine ----------
async function handover(options) {
  const cloud = await import('../src/cloud-state.mjs');
  const { state, published, limitBytes } = await stores();
  if (!options.replace && !options['dry-run'] && await cloud.readPointer(state)) {
    throw new Error('state is already saved in the bucket; --replace starts again from this machine');
  }
  if (options['dry-run']) return saveFromMachine(options, { cloud, state, published, limitBytes });
  await withMachineLock(async () => {
    const before = await writerOf(published, UNCLAIMED);
    if (ROOT === '' && before === WORKFLOW) {
      throw new Error('the workflow is the writer, so this machine may be behind it; run give-back first');
    }
    // An interrupted give-back leaves this marker with runs it never waited for.
    if (before === SWITCHING) await assertNoRunUnderWay();
    // Neither side publishes while the state moves.
    await setWriter(published, SWITCHING);
    try {
      await saveFromMachine(options, { cloud, state, published, limitBytes });
    } catch (error) {
      await setWriter(published, before);
      throw error;
    }
    await setWriter(published, WORKFLOW);
    log('the workflow is now the writer');
  });
}

// Holding the data service's lock means no upload from this machine is under way or can start, and no other change of
// writer either. Closing the connection releases it. A trial's own writer has no machine side (`root` 'trial/').
async function withMachineLock(work, root = ROOT) {
  if (root !== '') return work();
  const { default: pg } = await import('pg');
  const { DEFAULT_DATABASE_URL } = await import('../db/apply-schema.mjs');
  const db = new pg.Client({ connectionString: env.DATABASE_URL || DEFAULT_DATABASE_URL });
  await db.connect();
  try {
    const { rows: [lock] } = await db.query('SELECT pg_try_advisory_lock(hashtext($1)) AS got', [MACHINE_LOCK]);
    if (!lock.got) throw new Error('the data service or another change of writer is running on this machine; wait for it to end');
    return await work();
  } finally {
    await db.end();
  }
}

async function saveFromMachine(options, { cloud, state, published, limitBytes }) {
  if (!options['dry-run'] && !await trialAllowed(state, new Date())) throw new Error(NO_ALLOWANCE);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'handover-'));
  try {
    const libraryMd5 = await cloud.liveLibraryMd5(published);
    const live = libraryMd5 ? JSON.parse((await published.get('library.json')).toString('utf8')) : null;
    let from = path.resolve(env.DATA_ROOT || path.join(os.homedir(), 'thai-ui-library-data'));
    let database = null;
    let publishedAt = live?.generatedAt ?? new Date(0).toISOString();
    let seedRefreshedAt = new Date().toISOString();

    if (options['trial-queue']) {
      if (ROOT !== 'trial/' || live) throw new Error('--trial-queue starts an empty trial: B2_ROOT=trial/ with no trial library');
      from = path.join(scratch, 'trial');
      fs.mkdirSync(path.join(from, 'seed'), { recursive: true });
      fs.mkdirSync(path.join(from, 'state'));
      fs.copyFileSync(options['trial-queue'], path.join(from, 'seed/queue.jsonl'));
      publishedAt = new Date(0).toISOString();
    } else {
      if (!live) throw new Error('there is no published library to check the database against');
      if (!options['dry-run'] && ROOT === '' && process.platform === 'darwin') {
        const { stdout } = await promisify(execFile)('launchctl', ['list']);
        const running = LABELS.filter((label) => stdout.split('\n').some((line) => line.endsWith(`\t${label}`)));
        if (running.length) throw new Error(`stop these jobs first, so nothing changes the state afterwards: ${running.join(', ')}`);
      }
      if (!fs.existsSync(path.join(from, 'state/captured-hosts.json'))) {
        throw new Error(`${from} has no state/captured-hosts.json; the first run would capture every site again`);
      }
      database = path.join(scratch, 'database.dump');
      await dumpDatabase(database);
      await checkDumpRebuilds({ database, live, published, scratch });
    }

    const files = await packFiles(from, path.join(scratch, 'files.tar.gz'));
    const manifest = cloud.manifestOf({ id: cloud.setIdOf(new Date(), 'handover'), libraryMd5, publishedAt, seedRefreshedAt, library: live });
    const bytes = database ? fs.readFileSync(database) : null;
    if (options['dry-run']) return log(`dry run: would save ${manifest.id} (database ${bytes?.length ?? 0} bytes, files ${files.length} bytes); nothing was written`);
    await cloud.commitRun({
      state, published, libraryMd5, manifest, database: bytes, files, limitBytes: limitBytes, writer: SWITCHING, unclaimed: UNCLAIMED,
    });
    log(`saved ${manifest.id}: ${manifest.products} products, ${manifest.screens} screens`);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

// Restores the very dump that is about to be saved into a database of its own, publishes from it into a scratch
// folder against the live listing, and uploads nothing. DATABASE_URL must name the server inside PG_CONTAINER.
async function checkDumpRebuilds({ database, live, published, scratch }) {
  const { applySchema, DEFAULT_DATABASE_URL } = await import('../db/apply-schema.mjs');
  // createdb fails on a name that exists, so only a database made here is ever dropped.
  const name = `handover_check_${randomBytes(6).toString('hex')}`;
  await postgres(['createdb', '-U', 'thai_ui', name], {});
  try {
    await restoreDatabase(database, name);
    const url = new URL(env.DATABASE_URL || DEFAULT_DATABASE_URL);
    url.pathname = `/${name}`;
    await applySchema(url.href);
    await checkDatabaseRebuilds({ url: url.href, live, published, scratch });
  } finally {
    await postgres(['dropdb', '-U', 'thai_ui', name], {});
  }
}

async function checkDatabaseRebuilds({ url, live, published, scratch }) {
  const cloud = await import('../src/cloud-state.mjs');
  const { loadDomainList } = await import('../src/capture-ingest.mjs');
  const { publishLibrary } = await import('../src/library-publish.mjs');
  const { loadPublishedCatalog } = await import('../src/published-catalog.mjs');
  const { default: pg } = await import('pg');
  const blocklist = loadDomainList([repoFile('data/blocklist.txt')]);
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  const storeDir = path.join(scratch, 'store');
  try {
    await publishLibrary({ db, storeDir, blocklist, remoteKeys: await loadPublishedCatalog(published), existing: live, hide: false });
  } finally {
    await db.end();
  }
  const rebuilt = JSON.parse(fs.readFileSync(path.join(storeDir, 'library.json'), 'utf8'));
  log(`live library: ${live.products.length} products, ${live.screens.length} screens; rebuilt: ${rebuilt.products.length} products, ${rebuilt.screens.length} screens`);
  const problem = cloud.lossProblem(live, rebuilt, blocklist, 0);
  if (problem) throw new Error(`this database cannot rebuild the live library: ${problem}`);
}

// Going back to the machine: what the workflow saved since the handover, for that machine to restore (SPEC.md).
async function fetchState(folder) {
  if (!folder) throw new Error('name a folder to download the state into');
  const cloud = await import('../src/cloud-state.mjs');
  const loaded = await cloud.loadState({ ...await stores(), repair: false });
  if (!loaded) throw new Error('no state is saved in the bucket');
  const { state } = await stores();
  fs.mkdirSync(folder, { recursive: true });
  for (const file of [cloud.SET_FILES.database, cloud.SET_FILES.files]) {
    fs.writeFileSync(path.join(folder, file), await state.get(`sets/${loaded.pointer.set}/${file}`));
  }
  log(`downloaded state ${loaded.pointer.set} into ${folder}`);
}

// Stops the workflow from writing and downloads what it saved. The machine stays unable to write until resume-machine has checked
// the restore, or an older staged library could replace the newer one.
async function giveBack(folder) {
  if (!folder) throw new Error('name a folder to download the state into');
  const { published } = await stores();
  await withMachineLock(async () => {
    const before = await writerOf(published, UNCLAIMED);
    // Marked before the runs are listed: a run that starts later sees it and writes nothing.
    await setWriter(published, SWITCHING);
    try {
      await assertNoRunUnderWay();
      await fetchState(folder);
    } catch (error) {
      await setWriter(published, before);
      throw error;
    }
    log('neither side writes now; restore this download, then run resume-machine');
  });
}

// A run that read the marker before it changed may still be about to write.
async function assertNoRunUnderWay(root = ROOT) {
  if (root !== '') return;
  for (const status of ['requested', 'waiting', 'pending', 'queued', 'in_progress']) {
    const { total_count: count } = await github(`/actions/workflows/capture.yml/runs?status=${status}&per_page=1`);
    if (count) throw new Error(`a Capture run is ${status}; wait until it ends or cancel it, then try again`);
  }
}

// The same check handover makes, on the restored database: it can rebuild everything that is live.
async function resumeMachine() {
  const cloud = await import('../src/cloud-state.mjs');
  const { published } = await stores();
  if (ROOT === '' && !env.PUBLISHED_STORE) throw new Error("set PUBLISHED_STORE to the data service's staging folder");
  await withMachineLock(async () => {
    const writer = await writerOf(published, UNCLAIMED);
    if (writer !== SWITCHING) throw new Error(`run give-back first; the writer is ${writer}`);
    // The marker does not say that give-back got as far as waiting for the runs.
    await assertNoRunUnderWay();
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-'));
    try {
      const database = path.join(scratch, 'database.dump');
      await dumpDatabase(database);
      const live = JSON.parse((await published.get('library.json')).toString('utf8'));
      await checkDumpRebuilds({ database, live, published, scratch });
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
    // The data service prefers its staged library.json to the live one, and this one is older.
    const staged = env.PUBLISHED_STORE && path.join(env.PUBLISHED_STORE, 'library.json');
    if (staged && fs.existsSync(staged)) fs.renameSync(staged, `${staged}.before-resume`);
    await setWriter(published, MACHINE);
    log('the machine is now the writer');
  });
}

// Run by a person's machine with the bucket's own key: a trial's key cannot measure the rest of the bucket. A live
// write that had already passed its storage check would not leave the trial room, so none may be under way.
async function grantTrialAllowance() {
  if (ROOT !== 'trial/') throw new Error('trial-allowance needs B2_ROOT=trial/');
  const { allowance } = await stores();
  const { createB2Storage, b2ConfigFromEnv } = await import('../src/storage.mjs');
  const allow = (until) => allowance.put(TRIAL_ALLOWANCE_KEY, Buffer.from(`${JSON.stringify({ until })}\n`), 'application/json');
  await withMachineLock(async () => {
    const first = !await allowance.getObject(TRIAL_ALLOWANCE_KEY);
    // Ended until the checks pass, so a grant that stops part-way lets no trial write. Its being there already makes
    // live writes that start from here on leave the room.
    await allow(new Date(0).toISOString());
    try {
      await assertNoRunUnderWay('');
      const held = await createB2Storage(b2ConfigFromEnv()).bucketBytes();
      if (!hasTrialHeadroom(held)) throw new Error(`no room for a trial: the bucket and the trial's share come to ${held} bytes`);
    } catch (error) {
      // No trial can have written yet, so there is nothing to keep room for.
      if (first) await allowance.remove(TRIAL_ALLOWANCE_KEY);
      throw error;
    }
    const until = new Date(Date.now() + TRIAL_ALLOWANCE_DAYS * 86_400_000).toISOString();
    await allow(until);
    log(`a trial may write until ${until}; its room stays reserved until every version under trial/ is deleted`);
  }, '');
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'dry-run': { type: 'boolean', default: false }, replace: { type: 'boolean', default: false }, 'trial-queue': { type: 'string' } },
});
const commands = { gate, run, alert, handover: () => handover(values), 'fetch-state': () => fetchState(positionals[1]), 'give-back': () => giveBack(positionals[1]), 'resume-machine': resumeMachine, 'trial-allowance': grantTrialAllowance };
if (!Object.hasOwn(commands, positionals[0] ?? '')) {
  console.error('usage: node scripts/cloud-run.mjs gate|run|alert|handover [--dry-run] [--replace] [--trial-queue <file>] | fetch-state|give-back <folder> | resume-machine | trial-allowance');
  process.exit(2);
}
await commands[positionals[0]]();
