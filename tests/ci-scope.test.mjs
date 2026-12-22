// Intent: CI skips its checks for a Markdown or docs-only change, and on main only when a merged pull request
// already passed CI on exactly main's tree. A merge that combines two passing pull requests still runs (issue #103).
// Intent: a gallery-only change skips the Node tests, and a collector-only change skips the gallery checks.
// The two skips rest on facts the guards below keep true.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide, isDocsOnly } from '../scripts/ci-scope.mjs';

const TREE_A = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const TREE_B = '1d2c4e8a9f0b7c3d5e6f8a9b0c1d2e3f4a5b6c7d';
const TREE_AB = '9f8e7d6c5b4a39281706f5e4d3c2b1a098765432';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function pullRequest(changedFiles) {
  return decide({ event: 'pull_request', changedFiles, mainTree: null, pulls: [] });
}

test('a change of Markdown and docs only is docs-only; one code file among them is not', () => {
  assert.equal(isDocsOnly(['SPEC.md', 'docs/agents/issue-tracker.md']), true);
  assert.equal(isDocsOnly(['SPEC.md', 'gallery/qa/browse-flow.mjs']), false);
  assert.equal(isDocsOnly([]), false);
});

test('a pull request that changes only docs skips every check', () => {
  assert.deepEqual(pullRequest(['SPEC.md', 'docs/agents/issue-tracker.md']), { node: false, gallery: false, reason: 'only Markdown or docs changed' });
});

test('a pull request that changes only the gallery skips the Node tests and runs the gallery checks', () => {
  const decision = pullRequest(['gallery/qa/browse-flow.mjs', 'gallery/components/pane.tsx']);
  assert.equal(decision.node, false);
  assert.equal(decision.gallery, true);
});

test('a pull request that changes only the collector skips the gallery checks and runs the Node tests', () => {
  const decision = pullRequest(['collector/robots.mjs', 'collector/capture.mjs']);
  assert.equal(decision.node, true);
  assert.equal(decision.gallery, false);
});

test('a change that touches the gallery and the collector runs both', () => {
  const decision = pullRequest(['gallery/components/pane.tsx', 'collector/robots.mjs']);
  assert.equal(decision.node, true);
  assert.equal(decision.gallery, true);
});

test('a change to shared code runs both', () => {
  const decision = pullRequest(['src/library-query.mjs']);
  assert.equal(decision.node, true);
  assert.equal(decision.gallery, true);
});

test('a pull request whose changed files cannot be read runs both', () => {
  assert.deepEqual(pullRequest(null), { node: true, gallery: true, reason: 'changed files could not be read' });
});

test('a push to main with no merged pull request runs both', () => {
  const decision = decide({ event: 'push', changedFiles: ['src/library.mjs'], mainTree: TREE_A, pulls: [] });
  assert.equal(decision.node, true);
  assert.equal(decision.gallery, true);
});

test('main holding exactly the tree a passing pull request tested skips every check', () => {
  const decision = decide({
    event: 'push',
    changedFiles: ['gallery/qa/browse-flow.mjs'],
    mainTree: TREE_A,
    pulls: [{ ciPassed: true, tree: TREE_A }],
  });
  assert.equal(decision.node, false);
  assert.equal(decision.gallery, false);
});

test('a merge that combines two passing pull requests runs the checks on main', () => {
  const decision = decide({
    event: 'push',
    changedFiles: ['gallery/qa/browse-flow.mjs'],
    mainTree: TREE_AB,
    pulls: [{ ciPassed: true, tree: TREE_B }],
  });
  assert.equal(decision.gallery, true);
});

test('a merged pull request whose CI failed runs the checks on main', () => {
  const decision = decide({
    event: 'push',
    changedFiles: ['gallery/qa/browse-flow.mjs'],
    mainTree: TREE_A,
    pulls: [{ ciPassed: false, tree: TREE_A }],
  });
  assert.equal(decision.gallery, true);
});

function filesUnder(directory) {
  return fs.readdirSync(path.join(ROOT, directory), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.parentPath.includes('node_modules') && !entry.parentPath.includes('.next'))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

test('the Node tests import and read nothing under gallery/', () => {
  const selfName = path.basename(fileURLToPath(import.meta.url));
  for (const file of fs.readdirSync(path.join(ROOT, 'tests')).filter((name) => name.endsWith('.test.mjs') && name !== selfName)) {
    const text = fs.readFileSync(path.join(ROOT, 'tests', file), 'utf8');
    assert.doesNotMatch(text, /gallery\/|from ['"][^'"]*gallery/, `${file} refers to gallery/`);
  }
});

test('the gallery imports and reads nothing under collector/', () => {
  for (const file of filesUnder('gallery').filter((name) => /\.(ts|tsx|mjs|js)$/.test(name))) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /collector/, `${path.relative(ROOT, file)} refers to collector/`);
  }
});
