// The monthly launchd job ships as a file; loading it is left to the operator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { REPO } from './support/orchestrator.mjs';

const notMacOS = process.platform !== 'darwin' && 'launchd, plutil and launchctl exist only on macOS';

test('the monthly launchd job exists as a file and is not loaded', { skip: notMacOS }, async () => {
  const plistFile = path.join(REPO, 'launchd/com.thai-ui-library.monthly-run.plist');
  const { stdout } = await promisify(execFile)('plutil', ['-convert', 'json', '-o', '-', plistFile]);
  const plist = JSON.parse(stdout);

  assert.equal(plist.Label, 'com.thai-ui-library.monthly-run');
  assert.deepEqual(plist.StartCalendarInterval, { Day: 1, Hour: 2, Minute: 0 });
  const script = plist.ProgramArguments.at(-1);
  assert.match(script, /\/scripts\/monthly-run\.sh$/);
  const repoScript = path.join(REPO, 'scripts/monthly-run.sh');
  assert.ok(fs.statSync(repoScript).mode & 0o111, 'scripts/monthly-run.sh is not executable');

  await assert.rejects(
    promisify(execFile)('launchctl', ['print', `gui/${os.userInfo().uid}/${plist.Label}`]),
    'the monthly job is loaded on this Mac',
  );
});
