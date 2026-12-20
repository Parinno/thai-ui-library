// The health check judges fake run records, a fake launchctl and a stand-in bucket, never this machine's launchd or
// its storage key: HOME is a temporary folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { REPO } from './support/orchestrator.mjs';

const SCRIPT = path.join(REPO, 'scripts/capture-health.mjs');
const PREFIX = 'test.capture-health.';

function runRecord({ runId, mode, status, captured = 0, selected = 0, failed = 0 }) {
  const ended = new Date(Date.now() - 60 * 60_000).toISOString();
  return {
    runId,
    mode,
    status,
    startedAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
    heartbeatAt: ended,
    endedAt: ended,
    stopReason: null,
    counts: { selected, captured, failed, denied: 0 },
    disk: { startGb: 100, endGb: 100 },
  };
}

const named = (writer) => (res) => res.end(JSON.stringify({ writer }));

// `marker` answers the read of published/writer.json; without `settings` the machine has no storage settings file.
async function checkHealth({ runs, exitCodes = {}, marker = named('machine'), settings = true, env = {} }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-health-'));
  const data = path.join(root, 'thai-ui-library-data');
  const stateDir = path.join(data, 'state');
  const serviceDir = path.join(data, 'data-service');
  const launchdDir = path.join(root, 'launchd');
  const binDir = path.join(root, 'bin');
  for (const dir of [path.join(stateDir, 'runs'), serviceDir, launchdDir, binDir]) fs.mkdirSync(dir, { recursive: true });

  for (const run of runs) fs.writeFileSync(path.join(stateDir, 'runs', `${run.runId}.json`), JSON.stringify(run));
  fs.writeFileSync(path.join(serviceDir, 'after-collector.json'), JSON.stringify({ runs: {} }));
  for (const [job, code] of Object.entries(exitCodes)) {
    fs.writeFileSync(path.join(launchdDir, PREFIX + job), `state = not running\nlast exit code = ${code}\n`);
  }
  const fakeLaunchctl = path.join(binDir, 'launchctl');
  fs.writeFileSync(fakeLaunchctl, `#!/bin/sh\nfile="${launchdDir}/$(basename "$2")"\n[ -f "$file" ] || exit 113\ncat "$file"\n`);
  fs.chmodSync(fakeLaunchctl, 0o755);

  const bucket = http.createServer((req, res) => {
    if (req.url.startsWith('/b/published/writer.json')) return marker(res);
    res.statusCode = 404;
    return res.end('<Error><Code>NoSuchKey</Code></Error>');
  });
  await new Promise((done) => bucket.listen(0, '127.0.0.1', done));
  if (settings) {
    fs.writeFileSync(path.join(data, '.env'), `B2_BUCKET=b\nB2_ENDPOINT=http://127.0.0.1:${bucket.address().port}\nB2_REGION=r\nB2_KEY_ID=k\nB2_APPLICATION_KEY=s\n`);
  }

  // Only what the automation gives the script, so nothing in this shell can point it at the real bucket.
  const result = await new Promise((done) => {
    execFile(process.execPath, [SCRIPT], {
      env: { HOME: root, PATH: `${binDir}${path.delimiter}${process.env.PATH}`, LAUNCHD_LABEL_PREFIX: PREFIX, ...env },
      timeout: 30_000,
    }, (error, stdout) => done({ code: error ? error.code : 0, lines: stdout.trim().split('\n') }));
  });
  bucket.closeAllConnections();
  bucket.close();
  fs.rmSync(root, { recursive: true, force: true });
  return result;
}

test('a backfill run with nothing to do is healthy', async () => {
  const { code, lines } = await checkHealth({ runs: [runRecord({ runId: 'backfill-1', mode: 'backfill', status: 'empty' })] });
  assert.deepEqual(lines, ['all well: 1 collector run(s) in the window']);
  assert.equal(code, 1);
});

test('a new run that found an empty queue is flagged', async () => {
  const { code, lines } = await checkHealth({ runs: [runRecord({ runId: 'new-1', mode: 'new', status: 'empty' })] });
  assert.deepEqual(lines, ['new-1: ended empty']);
  assert.equal(code, 0);
});

test('a failed backfill run is still flagged', async () => {
  const { code, lines } = await checkHealth({ runs: [runRecord({ runId: 'backfill-2', mode: 'backfill', status: 'failure', selected: 5, failed: 5 })] });
  assert.ok(lines.includes('backfill-2: ended failure'), lines.join('\n'));
  assert.equal(code, 0);
});

test('launchd exit code 3 is fine for collector-backfill', async () => {
  const { code, lines } = await checkHealth({
    runs: [runRecord({ runId: 'backfill-3', mode: 'backfill', status: 'empty' })],
    exitCodes: { collector: 0, 'collector-backfill': 3, 'data-service-after-collector': 0, 'seed-refresh': 0 },
  });
  assert.deepEqual(lines, ['all well: 1 collector run(s) in the window']);
  assert.equal(code, 1);
});

test('launchd exit code 3 is still a problem for the new collector', async () => {
  const { code, lines } = await checkHealth({
    runs: [runRecord({ runId: 'backfill-4', mode: 'backfill', status: 'empty' })],
    exitCodes: { collector: 3, 'collector-backfill': 0 },
  });
  assert.deepEqual(lines, ['launchd collector: last exit code 3']);
  assert.equal(code, 0);
});

test('the other jobs keep their exit-code rules', async () => {
  const { code, lines } = await checkHealth({
    runs: [runRecord({ runId: 'new-2', mode: 'new', status: 'partial', selected: 10, captured: 9, failed: 1 })],
    exitCodes: { collector: 2, 'collector-backfill': 2, 'data-service-after-collector': 3, 'seed-refresh': 2 },
  });
  assert.ok(!lines.some((line) => line.startsWith('launchd collector')), lines.join('\n'));
  assert.ok(lines.includes('launchd data-service-after-collector: last exit code 3'), lines.join('\n'));
  assert.ok(lines.includes('launchd seed-refresh: last exit code 2'), lines.join('\n'));
  assert.equal(code, 0);
});

// Issue #87: the stopped jobs are a fault only while the machine is the one that publishes (ADR 0011).
test('the stopped machine jobs are healthy while the workflow is the writer', async () => {
  const { code, lines } = await checkHealth({ runs: [], exitCodes: { collector: 3 }, marker: named('workflow') });
  assert.deepEqual(lines, ["all well: the workflow is the library's writer, so this machine's jobs are not judged"]);
  assert.equal(code, 1);
});

test('the same stopped jobs are a problem while the machine is the writer', async () => {
  const { code, lines } = await checkHealth({ runs: [], exitCodes: { collector: 3 }, marker: named('machine') });
  assert.deepEqual(lines, ['no collector run started in the last 24 h', 'launchd collector: last exit code 3']);
  assert.equal(code, 0);
});

// Issue #87: the automation reads any exit but 0 as "all well", so an unknown writer has to be reported, not thrown.
test('a writer that cannot be told is reported, and the machine jobs are not', async (t) => {
  const cannotTell = async (why, options) => {
    const { code, lines } = await checkHealth({ runs: [], ...options });
    assert.equal(lines.length, 1, lines.join('\n'));
    assert.match(lines[0], /^cannot tell which side publishes the library/);
    assert.match(lines[0], why);
    assert.equal(code, 0);
  };
  // The answer Backblaze gave on 2026-12-20 (issue #84).
  const capReached = (res) => {
    res.writeHead(403, { 'Content-Type': 'application/xml' });
    res.end('<Error><Code>AccessDenied</Code><Message>Cannot download file, download bandwidth or transaction (Class B) cap exceeded.</Message></Error>');
  };
  await t.test('the daily download cap is used up', () => cannotTell(/cap exceeded/, { marker: capReached }));
  await t.test('storage never answers', () => cannotTell(/no answer/, { marker: () => {}, env: { WRITER_WAIT_S: '2' } }));
  await t.test('the settings file is missing', () => cannotTell(/missing file/, { settings: false }));
  await t.test('a change of writer is unfinished', () => cannotTell(/switching/, { marker: named('switching') }));
});
