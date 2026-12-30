// Decides which test and build steps run in ci.yml, and whether their dependencies are installed. The workflow scan
// is not gated by this and runs on every change.
// A Markdown or docs-only change runs none of them, or on main when the tree a merged pull request
// ran with CI passing is exactly main's tree. The Node tests skip a gallery-only change, and the gallery
// checks skip a collector-only change. Any doubt runs everything.

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DOCS_ONLY = [/^[^/]+\.md$/, /^docs\//];
const ZERO_SHA = /^0+$/;
const NOTHING = { node: false, gallery: false };
const EVERYTHING = { node: true, gallery: true };

export function isDocsOnly(files) {
  return files.length > 0 && files.every((file) => DOCS_ONLY.some((pattern) => pattern.test(file)));
}

function onlyUnder(files, directory) {
  return files.length > 0 && files.every((file) => file.startsWith(`${directory}/`));
}

// pulls: the merged pull requests that produced this push, each with the tree of its head and whether CI passed on that head.
export function decide({ event, changedFiles, mainTree, pulls }) {
  if (changedFiles && isDocsOnly(changedFiles)) {
    return { ...NOTHING, reason: 'only Markdown or docs changed' };
  }
  if (event === 'push' && pulls.some((pull) => pull.ciPassed && pull.tree === mainTree)) {
    return { ...NOTHING, reason: "main's tree is one a merged pull request already passed CI with" };
  }
  if (changedFiles && onlyUnder(changedFiles, 'gallery')) {
    // The Node tests import nothing under gallery/ (tests/ci-scope.test.mjs keeps that true).
    return { node: false, gallery: true, reason: 'only gallery changed' };
  }
  if (changedFiles && onlyUnder(changedFiles, 'collector')) {
    // The gallery imports nothing under collector/ (tests/ci-scope.test.mjs keeps that true).
    return { node: true, gallery: false, reason: 'only collector changed' };
  }
  return { ...EVERYTHING, reason: changedFiles ? 'code changed' : 'changed files could not be read' };
}

async function github(path, token) {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    },
  });
  if (!response.ok) throw new Error(`GET ${path} answered ${response.status}`);
  return response.json();
}

// A squash merge lands the pull request's content on main as one commit, so the head's tree is what main holds.
async function mergedPulls(repo, sha, token) {
  const commitPulls = await github(`/repos/${repo}/commits/${sha}/pulls`, token);
  const pulls = [];
  for (const pull of commitPulls.filter((candidate) => candidate.merged_at)) {
    const { head } = pull;
    const commit = await github(`/repos/${repo}/commits/${head.sha}`, token);
    const runs = await github(`/repos/${repo}/actions/runs?head_sha=${head.sha}&event=pull_request&per_page=100`, token);
    const ciPassed = runs.workflow_runs.some((run) => run.name === 'CI' && run.conclusion === 'success');
    pulls.push({ ciPassed, tree: commit.commit.tree.sha });
  }
  return pulls;
}

function changedFiles(base, head) {
  if (!base || ZERO_SHA.test(base)) return null;
  try {
    return execFileSync('git', ['diff', '--name-only', base, head], { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);
  } catch (error) {
    console.warn(`Could not read the changed files: ${error.message}`);
    return null;
  }
}

function writeOutputs({ node, gallery }) {
  if (!process.env.GITHUB_OUTPUT) return;
  appendFileSync(process.env.GITHUB_OUTPUT, `node=${node}\ngallery=${gallery}\ninstall=${node || gallery}\n`);
}

async function main() {
  const event = process.env.GITHUB_EVENT_NAME;
  const base = event === 'push' ? process.env.BEFORE_SHA : process.env.BASE_SHA;
  const files = changedFiles(base, 'HEAD');

  let mainTree = null;
  let pulls = [];
  if (event === 'push') {
    mainTree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
    try {
      pulls = await mergedPulls(process.env.GITHUB_REPOSITORY, process.env.GITHUB_SHA, process.env.GITHUB_TOKEN);
    } catch (error) {
      console.warn(`Could not read the merged pull request, so the checks run: ${error.message}`);
    }
  }

  const { node, gallery, reason } = decide({ event, changedFiles: files, mainTree, pulls });
  console.log(`node=${node} gallery=${gallery}: ${reason}`);
  writeOutputs({ node, gallery });
}

// Any failure here must leave every check running, so the scope step never fails the job itself.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.warn(`Could not decide the scope, so the checks run: ${error.message}`);
    writeOutputs(EVERYTHING);
  });
}
