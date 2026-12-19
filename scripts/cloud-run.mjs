// The daily capture on GitHub Actions (.github/workflows/capture.yml), and the one-time handover to it (ADR 0011).
//   node scripts/cloud-run.mjs gate       decide whether this run does anything (writes run=true|false to GITHUB_OUTPUT)
//   node scripts/cloud-run.mjs run        load state, capture, cut, publish, save state
//   node scripts/cloud-run.mjs alert      comment on the health issue when nothing new was published for 48 hours
//   node scripts/cloud-run.mjs handover [--dry-run] [--replace]   on the machine that has the capture data: check its
//                                         database can rebuild the live library, then save its state to the bucket
//   node scripts/cloud-run.mjs handover --trial-queue <file>      start an empty trial under B2_ROOT=trial/
// Env: the five B2_* settings (or DATA_SERVICE_ENV_FILE), B2_ROOT ('' for production, 'trial/' for a trial),
//   PG_CONTAINER (the Postgres container pg_dump and pg_restore run in), DATABASE_URL, CLOUD_WORK (scratch folder),
//   DATA_ROOT (handover only) [~/thai-ui-library-data], FORCE=1, CAPTURE_LIMIT [15], FAIL_FOR_DRILL=1,
//   GITHUB_TOKEN, GITHUB_REPOSITORY, ALERT_ISSUE [73], ALERT_AFTER_HOURS [48].
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { ALERT_MARKER, TRIAL_ALERT_MARKER, alertDue, collectorEnv, hoursSince, minutesOfRuns, seedRefreshDue, skipReason } from '../src/cloud-gates.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoFile = (name) => path.join(REPO, name);
const env = process.env;
const ROOT = env.B2_ROOT ?? '';
const LABELS = ['collector', 'collector-backfill', 'seed-refresh', 'data-service-after-collector'].map((name) => `com.parin.thai-ui-library.${name}`);

const log = (line) => console.log(`[cloud-run] ${line}`);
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
  // A pushed branch is a trial. It must never reach the live prefixes, whatever its settings say.
  if (env.GITHUB_EVENT_NAME === 'push' && ROOT !== 'trial/') throw new Error('a run started by a push writes only under trial/');
  const config = b2ConfigFromEnv();
  if (!config) throw new Error('set the B2_* settings');
  const at = (prefix) => createB2Storage({ ...config, prefix: `${ROOT}${prefix}`, sizePrefix: ROOT });
  return { state: at('state/'), published: at('published/') };
}

async function github(route, options = {}) {
  const response = await fetch(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}${route}`, {
    ...options,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${env.GITHUB_TOKEN}`, 'User-Agent': 'capture-workflow' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${route}`);
  return response.json();
}

async function minutesThisMonth(now) {
  const since = `${now.toISOString().slice(0, 7)}-01`;
  const runs = [];
  for (let page = 1; ; page++) {
    const body = await github(`/actions/workflows/capture.yml/runs?created=%3E%3D${since}&per_page=100&page=${page}`);
    runs.push(...body.workflow_runs);
    if (runs.length >= body.total_count || !body.workflow_runs.length) break;
  }
  return minutesOfRuns(runs, { currentRunId: env.GITHUB_RUN_ID });
}

async function gate() {
  const { readPointer } = await import('../src/cloud-state.mjs');
  const { state, published } = await stores();
  const now = new Date();
  let minutes = 0;
  try {
    minutes = await minutesThisMonth(now);
  } catch (error) {
    log(`could not count this month's minutes: ${error.message}`);
  }
  const reason = skipReason({
    pointer: await readPointer(state), minutes, bucketBytes: await published.bucketBytes(), now, force: env.FORCE === '1',
  });
  summary(reason ? `skipped: ${reason}` : `running; ${minutes} workflow minutes used this month before this run`);
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `run=${reason ? 'false' : 'true'}\n`);
}

function inherit(args, extra, { timeoutMin } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: REPO, env: { ...env, ...extra }, stdio: 'inherit' });
    const timer = timeoutMin && setTimeout(() => child.kill('SIGTERM'), timeoutMin * 60_000);
    child.on('error', reject);
    child.on('close', (code) => { clearTimeout(timer); resolve(code); });
  });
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
const restoreDatabase = (file) => postgres(['pg_restore', '-U', 'thai_ui', '-d', 'thai_ui', '--no-owner', '--exit-on-error'], { input: file });

async function packFiles(from, to) {
  const wanted = ['seed/queue.jsonl', 'state'].filter((name) => fs.existsSync(path.join(from, name)));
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

async function capture(work, startedAt) {
  const stateDir = path.join(work, 'state');
  const out = path.join(work, 'captures', new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10));
  const collect = (mode, limit, watchdogMin) => inherit([repoFile('collector/collect.mjs')], {
    ...collectorEnv({ repo: REPO, work, out, mode, limit, watchdogMin }), COLLECTOR_VERSION: env.GITHUB_SHA ?? '',
  });
  const limit = Number(env.CAPTURE_LIMIT || 15);
  await collect('new', limit, 40);
  const fresh = readRuns(stateDir).filter((run) => run.mode === 'new' && Date.parse(run.startedAt) >= startedAt);
  const taken = fresh.reduce((sum, run) => sum + run.counts.captured, 0);
  const selected = fresh.reduce((sum, run) => sum + run.counts.selected, 0);
  // Nothing from many sites means the runner is at fault, not the sites: saving this state would list them all as refusing.
  if (!fresh.length || (taken === 0 && (selected >= 5 || fresh.some((run) => run.stopReason)))) {
    throw new Error(`the capture took none of ${selected} sites; nothing was saved`);
  }
  summary(`new sites captured: ${taken} of ${selected}`);
  await collect('backfill', limit, 12);
  return out;
}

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
  if (report.blur?.failed > report.blur?.done) throw new Error(`${report.blur.failed} of ${report.blur.pending} images could not be cut; nothing was published`);
  summary(`data service: ${JSON.stringify(summarize(report))}`);
  return report;
}

async function run() {
  if (env.FAIL_FOR_DRILL === '1') throw new Error('failing on purpose to check the alert');
  const cloud = await import('../src/cloud-state.mjs');
  const { uploadPublishedStore } = await import('../src/published-store-upload.mjs');
  const { loadDomainList } = await import('../src/capture-ingest.mjs');
  const { applySchema } = await import('../db/apply-schema.mjs');
  const { state, published } = await stores();
  const startedAt = Date.now();
  const work = path.resolve(env.CLOUD_WORK || path.join(env.RUNNER_TEMP || os.tmpdir(), 'capture'));
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });

  const loaded = await cloud.loadState({ state, published });
  if (!loaded) return summary('no state has been handed over yet; nothing to do');
  const { pointer, libraryMd5 } = loaded;
  summary(`loaded state ${pointer.set}${loaded.recovered ? ' (recovered from a run that stopped before moving the pointer)' : ''}`);
  const live = libraryMd5 ? JSON.parse((await published.get('library.json')).toString('utf8')) : null;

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

  let { seedRefreshedAt } = pointer;
  if (ROOT === '' && seedRefreshDue(seedRefreshedAt, new Date())) {
    const code = await inherit([repoFile('scripts/refresh-seed-queue.mjs'),
      '--queue', path.join(work, 'seed/queue.jsonl'),
      '--blocklist', repoFile('data/blocklist.txt'),
      '--seeds', repoFile('data/seed/clusters.jsonl'),
      '--overrides', repoFile('data/seed/category-overrides.txt'),
      '--crux-dir', path.join(work, 'crux'),
    ], {}, { timeoutMin: 15 });
    if (code === 0) seedRefreshedAt = new Date().toISOString();
    summary(code === 0 ? 'weekly search for new sites done' : `weekly search for new sites failed (exit ${code}); it is tried again next run`);
  }

  const out = await capture(work, startedAt);
  const staged = path.join(work, 'staging/library.json');
  const report = fs.existsSync(path.join(out, 'results.json')) ? await cutAndPublishLocally(work, out) : null;

  const files = await packFiles(work, path.join(work, 'files.tar.gz'));
  const databaseFile = path.join(work, 'database.dump');
  await dumpDatabase(databaseFile);
  const next = fs.existsSync(staged) ? JSON.parse(fs.readFileSync(staged, 'utf8')) : null;
  const problem = next && cloud.lossProblem(live, next, loadDomainList([repoFile('data/blocklist.txt')]));
  if (problem) throw new Error(`refusing to publish: ${problem}. Nothing was written.`);

  const manifest = cloud.manifestOf({
    id: cloud.setIdOf(new Date(), env.GITHUB_RUN_ID || process.pid),
    libraryMd5: next ? cloud.libraryMd5Of(fs.readFileSync(staged)) : libraryMd5,
    publishedAt: report?.blur?.done > 0 ? new Date().toISOString() : pointer.publishedAt,
    seedRefreshedAt,
    library: next ?? live,
  });
  const save = () => cloud.saveSet(state, manifest, { database: fs.readFileSync(databaseFile), files });
  if (next) {
    const uploaded = await uploadPublishedStore({
      storage: published,
      storeDir: path.join(work, 'staging'),
      beforeLibrary: async () => {
        if ((await cloud.liveLibraryMd5(published)) !== libraryMd5) {
          throw new Error('library.json changed while this run was working; it was left as it is');
        }
        await save();
      },
    });
    summary(`uploaded ${uploaded.imagesUploaded} images; the library has ${manifest.products} products and ${manifest.screens} screens`);
  } else {
    await save();
    summary('nothing was captured, so the library was left as it is');
  }
  await cloud.movePointer(state, manifest);
  const pruned = await cloud.pruneSets(state);
  summary(`saved state ${manifest.id}${pruned.length ? `; removed ${pruned.length} old state sets` : ''}`);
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
    body: JSON.stringify({ body: `${marker}\n${ROOT ? 'Trial: ' : ''}${age} The library stays as it was. See the [latest capture run](${runUrl}).` }),
  });
  summary(`commented on issue ${issue}`);
}

// ---------- handover, run by a person's machine ----------
async function handover(options) {
  const cloud = await import('../src/cloud-state.mjs');
  const { state, published } = await stores();
  if (!options.replace && !options['dry-run'] && await cloud.readPointer(state)) {
    throw new Error('state is already saved in the bucket; --replace starts again from this machine');
  }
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
      await checkDatabaseRebuilds({ live, published, scratch });
      database = path.join(scratch, 'database.dump');
      await dumpDatabase(database);
    }

    const files = await packFiles(from, path.join(scratch, 'files.tar.gz'));
    const manifest = cloud.manifestOf({ id: cloud.setIdOf(new Date(), 'handover'), libraryMd5, publishedAt, seedRefreshedAt, library: live });
    const bytes = database ? fs.readFileSync(database) : null;
    if (options['dry-run']) return log(`dry run: would save ${manifest.id} (database ${bytes?.length ?? 0} bytes, files ${files.length} bytes); nothing was written`);
    await cloud.saveSet(state, manifest, { database: bytes, files });
    await cloud.movePointer(state, manifest);
    log(`saved ${manifest.id}: ${manifest.products} products, ${manifest.screens} screens`);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

// Publishes from this database into a scratch folder, against the live listing, and uploads nothing.
async function checkDatabaseRebuilds({ live, published, scratch }) {
  const cloud = await import('../src/cloud-state.mjs');
  const { loadDomainList } = await import('../src/capture-ingest.mjs');
  const { publishLibrary } = await import('../src/library-publish.mjs');
  const { loadPublishedCatalog } = await import('../src/published-catalog.mjs');
  const { DEFAULT_DATABASE_URL } = await import('../db/apply-schema.mjs');
  const { default: pg } = await import('pg');
  const blocklist = loadDomainList([repoFile('data/blocklist.txt')]);
  const db = new pg.Client({ connectionString: env.DATABASE_URL || DEFAULT_DATABASE_URL });
  await db.connect();
  const storeDir = path.join(scratch, 'store');
  try {
    await publishLibrary({ db, storeDir, blocklist, remoteKeys: await loadPublishedCatalog(published), existing: live });
  } finally {
    await db.end();
  }
  const rebuilt = JSON.parse(fs.readFileSync(path.join(storeDir, 'library.json'), 'utf8'));
  log(`live library: ${live.products.length} products, ${live.screens.length} screens; rebuilt: ${rebuilt.products.length} products, ${rebuilt.screens.length} screens`);
  const problem = cloud.lossProblem(live, rebuilt, blocklist, 0);
  if (problem) throw new Error(`this database cannot rebuild the live library: ${problem}`);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'dry-run': { type: 'boolean', default: false }, replace: { type: 'boolean', default: false }, 'trial-queue': { type: 'string' } },
});
const commands = { gate, run, alert, handover: () => handover(values) };
if (!Object.hasOwn(commands, positionals[0] ?? '')) {
  console.error('usage: node scripts/cloud-run.mjs gate|run|alert|handover [--dry-run] [--replace] [--trial-queue <file>]');
  process.exit(2);
}
await commands[positionals[0]]();
