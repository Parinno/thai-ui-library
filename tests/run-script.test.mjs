// Intent: on 2026-12-21 the weekly search was stopped at its 15-minute limit, but the script it had started went on probing beside
// the capture for another 13 minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { runScript } from '../src/run-script.mjs';

const isRunning = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function until(what, condition) {
  for (const end = Date.now() + 10_000; Date.now() < end; await sleep(20)) if (condition()) return;
  throw new Error(`waited 10 s for ${what}`);
}

test('stopping a script also stops the script it started', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'run-script-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const pidFile = path.join(folder, 'pid');
  const inner = path.join(folder, 'inner.mjs');
  const outer = path.join(folder, 'outer.mjs');
  // It ends by itself after a minute, so a failing test leaves nothing behind.
  fs.writeFileSync(inner, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(`${pidFile}.part`)}, String(process.pid)); fs.renameSync(${JSON.stringify(`${pidFile}.part`)}, ${JSON.stringify(pidFile)}); setTimeout(() => {}, 60_000);`);
  fs.writeFileSync(outer, `import { execFileSync } from 'node:child_process'; execFileSync(process.execPath, [${JSON.stringify(inner)}], { stdio: 'inherit' });`);

  const limit = new AbortController();
  const ended = runScript([outer], { signal: limit.signal });
  await until('the inner script to start', () => fs.existsSync(pidFile));
  const pid = Number(fs.readFileSync(pidFile, 'utf8'));
  limit.abort();
  assert.equal(await ended, null);
  await until('the inner script to end', () => !isRunning(pid));
});

test('a script that ends by itself gives its exit code, and a limit that passes later does nothing', async () => {
  const limit = new AbortController();
  assert.equal(await runScript(['--eval', 'process.exit(3)'], { signal: limit.signal }), 3);
  limit.abort();
});
