// Splits tests/*.test.mjs into the groups of ci.yml's Node tests job. The three slow files each get a group of
// their own; every other test file runs together in 'everything-else'. A test file added later lands there
// without an edit here.
// Usage: node scripts/ci-test-groups.mjs <group>   prints the group's test paths, one per line.

import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const OWN_GROUP_FILES = {
  'kept-captures': 'kept-captures.test.mjs',
  'collector-page-choice': 'collector-page-choice.test.mjs',
  'collector-concurrency': 'collector-concurrency.test.mjs',
};
export const REST_GROUP = 'everything-else';
export const GROUPS = [...Object.keys(OWN_GROUP_FILES), REST_GROUP];

// fileNames: the names in tests/, as listed. Throws when one of the named files is missing, so a renamed
// test cannot drop out of CI without a failure.
export function testPathsForGroup(group, fileNames) {
  if (!GROUPS.includes(group)) throw new Error(`unknown test group: ${group}`);
  for (const name of Object.values(OWN_GROUP_FILES)) {
    if (!fileNames.includes(name)) throw new Error(`${name} is not in tests/, so its group would run nothing`);
  }
  const owned = new Set(Object.values(OWN_GROUP_FILES));
  const names = group === REST_GROUP
    ? fileNames.filter((name) => name.endsWith('.test.mjs') && !owned.has(name))
    : [OWN_GROUP_FILES[group]];
  return names.sort().map((name) => `tests/${name}`);
}

async function main() {
  const [group] = process.argv.slice(2);
  const fileNames = readdirSync('tests');
  for (const testPath of testPathsForGroup(group, fileNames)) console.log(testPath);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
