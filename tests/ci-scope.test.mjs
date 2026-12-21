// Intent: CI skips its checks for a Markdown or docs-only change, and on main only when a merged pull request
// already passed CI on exactly main's tree. A merge that combines two passing pull requests still runs (issue #103).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide, isDocsOnly } from '../scripts/ci-scope.mjs';

const TREE_A = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const TREE_B = '1d2c4e8a9f0b7c3d5e6f8a9b0c1d2e3f4a5b6c7d';
const TREE_AB = '9f8e7d6c5b4a39281706f5e4d3c2b1a098765432';

test('a change of Markdown and docs only is docs-only; one code file among them is not', () => {
  assert.equal(isDocsOnly(['SPEC.md', 'docs/agents/issue-tracker.md']), true);
  assert.equal(isDocsOnly(['SPEC.md', 'gallery/qa/browse-flow.mjs']), false);
  assert.equal(isDocsOnly([]), false);
});

test('a pull request that changes only docs skips the checks', () => {
  const decision = decide({ event: 'pull_request', changedFiles: ['SPEC.md', 'docs/agents/issue-tracker.md'], mainTree: null, pulls: [] });
  assert.equal(decision.run, false);
});

test('a pull request that changes code runs the checks', () => {
  const decision = decide({ event: 'pull_request', changedFiles: ['tests/library-query.test.mjs'], mainTree: null, pulls: [] });
  assert.equal(decision.run, true);
});

test('a pull request whose changed files cannot be read runs the checks', () => {
  const decision = decide({ event: 'pull_request', changedFiles: null, mainTree: null, pulls: [] });
  assert.equal(decision.run, true);
});

test('a push to main with no merged pull request runs the checks', () => {
  const decision = decide({ event: 'push', changedFiles: ['src/library.mjs'], mainTree: TREE_A, pulls: [] });
  assert.equal(decision.run, true);
});

test('main holding exactly the tree a passing pull request tested skips the checks', () => {
  const decision = decide({
    event: 'push',
    changedFiles: ['gallery/qa/browse-flow.mjs'],
    mainTree: TREE_A,
    pulls: [{ ciPassed: true, tree: TREE_A }],
  });
  assert.equal(decision.run, false);
});

test('a merge that combines two passing pull requests runs the checks on main', () => {
  const decision = decide({
    event: 'push',
    changedFiles: ['gallery/qa/browse-flow.mjs'],
    mainTree: TREE_AB,
    pulls: [{ ciPassed: true, tree: TREE_B }],
  });
  assert.equal(decision.run, true);
});

test('a merged pull request whose CI failed runs the checks on main', () => {
  const decision = decide({
    event: 'push',
    changedFiles: ['gallery/qa/browse-flow.mjs'],
    mainTree: TREE_A,
    pulls: [{ ciPassed: false, tree: TREE_A }],
  });
  assert.equal(decision.run, true);
});
