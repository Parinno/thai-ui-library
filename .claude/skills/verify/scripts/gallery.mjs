#!/usr/bin/env node
// Starts, checks and stops one gallery dev server for verification, owned by this checkout.
//   node .claude/skills/verify/scripts/gallery.mjs start [--store fixture|<dir>] [--port 3191]
//   node .claude/skills/verify/scripts/gallery.mjs doctor
//   node .claude/skills/verify/scripts/gallery.mjs stop
// State lives in .verify/gallery.json, the server log in .verify/logs/. Stop kills only the process group
// this script started, and never touches .verify/evidence/.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const VERIFY_DIR = path.join(REPO, '.verify');
const STATE_FILE = path.join(VERIFY_DIR, 'gallery.json');
// The gallery reads real data from B2 (gallery/README.md), not from published-sample. For real data, drive
// prod read-only with run-journey.mjs --base instead.
const STORES = { fixture: path.join(REPO, 'tests/fixtures/library') };
const READY_TIMEOUT_MS = 120_000;

const [command, ...rest] = process.argv.slice(2);
const option = (name, fallback) => {
  const index = rest.indexOf(`--${name}`);
  return index === -1 ? fallback : rest[index + 1];
};

const readState = () => (fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : null);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function portFree(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(true));
  });
}

function listenerPids(port) {
  try {
    return execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).map(Number);
  } catch { return []; }
}

const processGroup = (pid) => Number(execFileSync('ps', ['-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' }).trim());

// One image the store says is shown: its bytes must come back from /img/full unchanged.
function sampleImage(storeDir) {
  const library = JSON.parse(fs.readFileSync(path.join(storeDir, 'library.json'), 'utf8'));
  for (const section of library.screens) {
    const version = section.versions.find((candidate) => candidate.blurState === 'done' && candidate.imageKeyFull);
    if (version && section.flavor !== 'page-chrome' && fs.existsSync(path.join(storeDir, version.imageKeyFull))) return version.imageKeyFull;
  }
  return null;
}

async function start() {
  const existing = readState();
  if (existing && alive(existing.pid)) {
    console.error(`Already running: ${existing.base} (pid ${existing.pid}). Run doctor, or stop first.`);
    process.exit(1);
  }
  const storeName = option('store', 'fixture');
  const storeDir = path.resolve(STORES[storeName] ?? storeName);
  if (!fs.existsSync(path.join(storeDir, 'library.json'))) {
    console.error(`No library.json in ${storeDir}.`);
    process.exit(1);
  }
  for (const dir of [REPO, path.join(REPO, 'gallery')]) {
    if (!fs.existsSync(path.join(dir, 'node_modules'))) {
      console.error(`Missing ${path.relative(REPO, dir) || '.'}/node_modules. Run: (cd ${dir} && npm ci)`);
      process.exit(1);
    }
  }
  const port = Number(option('port', 3191));
  if (!(await portFree(port))) {
    console.error(`Port ${port} is taken by pid ${listenerPids(port).join(', ') || '?'}. Not ours: pick another with --port.`);
    process.exit(1);
  }

  fs.mkdirSync(path.join(VERIFY_DIR, 'logs'), { recursive: true });
  const log = path.join(VERIFY_DIR, 'logs', `gallery-${port}.log`);
  const out = fs.openSync(log, 'w');
  const env = { ...process.env, PUBLISHED_STORE: storeDir, NEXT_TELEMETRY_DISABLED: '1' };
  delete env.PUBLISHED_STORE_B2_PREFIX; // the gallery refuses to start with both stores set
  const child = spawn(process.execPath, [path.join(REPO, 'gallery/node_modules/next/dist/bin/next'), 'dev', '--port', String(port)], {
    cwd: path.join(REPO, 'gallery'), env, detached: true, stdio: ['ignore', out, out],
  });
  child.unref();
  const base = `http://localhost:${port}`;
  const state = { pid: child.pid, pgid: child.pid, port, base, store: storeDir, storeName, log, checkout: REPO, startedAt: new Date().toISOString() };
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);

  // Ready means a real page renders from the store, not just that the port answers.
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (!alive(child.pid)) break;
    try {
      const response = await fetch(`${base}/website`);
      const html = await response.text();
      if (response.status === 200 && /<h1[^>]*>Website<\/h1>/.test(html)) {
        console.log(`Ready: ${base} (store ${storeName}: ${storeDir})`);
        console.log(`Log: ${log}`);
        return;
      }
    } catch { /* not listening yet */ }
    await sleep(1000);
  }
  console.error(`Not ready after ${READY_TIMEOUT_MS / 1000}s. Last lines of ${log}:`);
  console.error(fs.readFileSync(log, 'utf8').split('\n').slice(-20).join('\n'));
  await stop();
  process.exit(1);
}

async function doctor() {
  const state = readState();
  if (!state) { console.log('FAIL no gallery started by this skill (.verify/gallery.json missing). Run start.'); process.exit(1); }
  const problems = [];
  const ok = (message) => console.log(`ok   ${message}`);
  if (alive(state.pid)) ok(`process group ${state.pgid} is alive`); else problems.push(`pid ${state.pid} is gone`);
  if (state.checkout !== REPO) problems.push(`state belongs to ${state.checkout}, not this checkout`);
  const owners = listenerPids(state.port);
  const ours = owners.filter((pid) => { try { return processGroup(pid) === state.pgid; } catch { return false; } });
  if (ours.length) ok(`port ${state.port} is held by our process group`); else problems.push(`port ${state.port} is held by ${owners.join(', ') || 'nobody'}, not group ${state.pgid}`);
  try {
    const response = await fetch(`${state.base}/website`);
    if (response.status === 200) ok('/website renders'); else problems.push(`/website answered ${response.status}`);
    const key = sampleImage(state.store);
    if (!key) problems.push(`store ${state.store} has no shown image to probe`);
    else {
      const image = await fetch(`${state.base}/${key.replace(/^images\//, 'img/')}`);
      const bytes = Buffer.from(await image.arrayBuffer());
      const local = fs.readFileSync(path.join(state.store, key));
      const same = createHash('sha256').update(bytes).digest('hex') === createHash('sha256').update(local).digest('hex');
      if (image.status === 200 && same) ok(`serves store ${state.storeName} (${key} byte for byte)`);
      else problems.push(`/img for ${key} answered ${image.status}${same ? '' : ', bytes differ: another store?'}`);
    }
  } catch (error) {
    problems.push(`cannot reach ${state.base}: ${error.message}`);
  }
  for (const problem of problems) console.log(`FAIL ${problem}`);
  console.log(problems.length ? `Not worth driving. Log: ${state.log}` : `Healthy: ${state.base}`);
  process.exit(problems.length ? 1 : 0);
}

async function stop() {
  const state = readState();
  if (!state) { console.log('Nothing to stop.'); return; }
  if (alive(state.pid)) {
    try { process.kill(-state.pgid, 'SIGTERM'); } catch { /* already gone */ }
    for (let i = 0; i < 50 && alive(state.pid); i++) await sleep(200);
    if (alive(state.pid)) { try { process.kill(-state.pgid, 'SIGKILL'); } catch { /* gone */ } }
  }
  // Next may leave a worker behind in the same group for a moment.
  for (let i = 0; i < 25 && listenerPids(state.port).length; i++) await sleep(200);
  const left = listenerPids(state.port).filter((pid) => { try { return processGroup(pid) === state.pgid; } catch { return false; } });
  for (const pid of left) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } }
  fs.rmSync(STATE_FILE, { force: true });
  console.log(`Stopped group ${state.pgid} on port ${state.port}. Evidence kept in ${path.join(VERIFY_DIR, 'evidence')}`);
}

const commands = { start, doctor, stop };
if (!commands[command]) {
  console.error('Usage: gallery.mjs start [--store fixture|<dir>] [--port 3191] | doctor | stop');
  process.exit(2);
}
await commands[command]();
