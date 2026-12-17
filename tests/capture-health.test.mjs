// The health check judges fake run records and a fake launchctl, never this machine's launchd.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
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

function checkHealth({ runs, exitCodes = {} }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-health-'));
  const stateDir = path.join(root, 'state');
  const serviceDir = path.join(root, 'data-service');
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

  const result = spawnSync(process.execPath, [SCRIPT], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${binDir}${path.delimiter}${process.env.PATH}`,
      COLLECTOR_STATE_DIR: stateDir,
      DATA_SERVICE_STATE_DIR: serviceDir,
      LAUNCHD_LABEL_PREFIX: PREFIX,
      WINDOW_HOURS: '24',
    },
  });
  fs.rmSync(root, { recursive: true, force: true });
  return { code: result.status, lines: result.stdout.trim().split('\n') };
}

test('a backfill run with nothing to do is healthy', () => {
  const { code, lines } = checkHealth({ runs: [runRecord({ runId: 'backfill-1', mode: 'backfill', status: 'empty' })] });
  assert.deepEqual(lines, ['all well: 1 collector run(s) in the window']);
  assert.equal(code, 1);
});

test('a new run that found an empty queue is flagged', () => {
  const { code, lines } = checkHealth({ runs: [runRecord({ runId: 'new-1', mode: 'new', status: 'empty' })] });
  assert.deepEqual(lines, ['new-1: ended empty']);
  assert.equal(code, 0);
});

test('a failed backfill run is still flagged', () => {
  const { code, lines } = checkHealth({ runs: [runRecord({ runId: 'backfill-2', mode: 'backfill', status: 'failure', selected: 5, failed: 5 })] });
  assert.ok(lines.includes('backfill-2: ended failure'), lines.join('\n'));
  assert.equal(code, 0);
});

test('launchd exit code 3 is fine for collector-backfill', () => {
  const { code, lines } = checkHealth({
    runs: [runRecord({ runId: 'backfill-3', mode: 'backfill', status: 'empty' })],
    exitCodes: { collector: 0, 'collector-backfill': 3, 'data-service-after-collector': 0, 'seed-refresh': 0 },
  });
  assert.deepEqual(lines, ['all well: 1 collector run(s) in the window']);
  assert.equal(code, 1);
});

test('launchd exit code 3 is still a problem for the new collector', () => {
  const { code, lines } = checkHealth({
    runs: [runRecord({ runId: 'backfill-4', mode: 'backfill', status: 'empty' })],
    exitCodes: { collector: 3, 'collector-backfill': 0 },
  });
  assert.deepEqual(lines, ['launchd collector: last exit code 3']);
  assert.equal(code, 0);
});

test('the other jobs keep their exit-code rules', () => {
  const { code, lines } = checkHealth({
    runs: [runRecord({ runId: 'new-2', mode: 'new', status: 'partial', selected: 10, captured: 9, failed: 1 })],
    exitCodes: { collector: 2, 'collector-backfill': 2, 'data-service-after-collector': 3, 'seed-refresh': 2 },
  });
  assert.ok(!lines.some((line) => line.startsWith('launchd collector')), lines.join('\n'));
  assert.ok(lines.includes('launchd data-service-after-collector: last exit code 3'), lines.join('\n'));
  assert.ok(lines.includes('launchd seed-refresh: last exit code 2'), lines.join('\n'));
  assert.equal(code, 0);
});
