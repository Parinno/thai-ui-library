// Intent: every Node test file runs in exactly one CI test job, and a test file added later lands in
// 'everything-else' (THUL-96 part 5: the three slow files get their own jobs, the rest share one).
// Fixture: the real tests/ listing, plus one new file name.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUPS, OWN_GROUP_FILES, REST_GROUP, testPathsForGroup } from '../scripts/ci-test-groups.mjs';

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const listing = fs.readdirSync(TESTS_DIR);
const testFiles = listing.filter((name) => name.endsWith('.test.mjs'));

test('every test file runs in exactly one group', () => {
  const assigned = GROUPS.flatMap((group) => testPathsForGroup(group, listing)).sort();
  assert.deepEqual(assigned, testFiles.map((name) => `tests/${name}`).sort());
});

test('a test file added later lands in everything-else and in no other group', () => {
  const withNew = [...listing, 'brand-new.test.mjs'];
  assert.ok(testPathsForGroup(REST_GROUP, withNew).includes('tests/brand-new.test.mjs'));
  for (const group of Object.keys(OWN_GROUP_FILES)) {
    assert.ok(!testPathsForGroup(group, withNew).includes('tests/brand-new.test.mjs'));
  }
});

test('a named slow file missing from tests/ fails instead of dropping out of CI', () => {
  const without = listing.filter((name) => name !== OWN_GROUP_FILES['kept-captures']);
  assert.throws(() => testPathsForGroup(REST_GROUP, without), /kept-captures\.test\.mjs/);
});
