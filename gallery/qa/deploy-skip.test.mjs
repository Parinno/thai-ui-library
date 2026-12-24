// node --test gallery/qa/deploy-skip.test.mjs
// Intent (issue #84): a merge that changes nothing the gallery is built from must not deploy, because a deploy
// empties the CDN's image cache; a merge that does change it must always deploy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.join(import.meta.dirname, '../..');
const { ignoreCommand } = JSON.parse(fs.readFileSync(path.join(root, 'gallery/vercel.json'), 'utf8'));
// What .vercelignore lets through is all that a build can see.
const rules = fs.readFileSync(path.join(root, '.vercelignore'), 'utf8').split('\n');
// A folder let through only to reach one inside it ("/data/*" follows "!/data") is not itself uploaded.
const uploaded = rules.filter((rule) => rule.startsWith('!/')).map((rule) => rule.slice(2))
  .filter((name) => name !== '.git' && !rules.includes(`/${name}/*`));

// Vercel runs the command in the gallery folder: exit 0 cancels the build, exit 1 builds.
function repository(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-skip-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
  git('init', '-q');
  const commit = (file) => {
    fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    fs.appendFileSync(path.join(dir, file), 'change\n');
    git('add', '-A');
    git('commit', '-qm', file);
    return git('rev-parse', 'HEAD');
  };
  commit('gallery/package.json');
  const builds = (previous) => spawnSync('sh', ['-c', ignoreCommand], {
    cwd: path.join(dir, 'gallery'),
    env: { ...process.env, VERCEL_GIT_PREVIOUS_SHA: previous, VERCEL_GIT_COMMIT_SHA: git('rev-parse', 'HEAD') },
  }).status;
  return { commit, builds };
}

// Vercel deletes what .vercelignore ignores before it runs the command; without this, git fails there and every commit builds.
test('git is still there when the command runs', () => {
  assert.match(fs.readFileSync(path.join(root, '.vercelignore'), 'utf8'), /^!\/\.git$/m);
});

test('a merge outside what the gallery is built from is not deployed', (t) => {
  const { commit, builds } = repository(t);
  const deployed = commit('src/library-query.mjs');
  commit('publisher/publish_sample.py');
  commit('data/blocklist.txt');
  commit('SPEC.md');
  assert.equal(builds(deployed), 0);
});

test('a change to anything the gallery is built from is deployed', (t) => {
  const { commit, builds } = repository(t);
  assert.deepEqual(uploaded, ['gallery', 'src', 'data/names']);
  for (const file of [...uploaded.map((folder) => `${folder}/page.tsx`), '.vercelignore']) {
    const deployed = commit('SPEC.md');
    commit(file);
    assert.equal(builds(deployed), 1, file);
  }
});

test('a gallery change stays due while later merges leave the gallery alone', (t) => {
  const { commit, builds } = repository(t);
  const deployed = commit('SPEC.md');
  commit('gallery/app/page.tsx');
  commit('publisher/publish_sample.py');
  assert.equal(builds(deployed), 1);
});

test('it deploys when what is live cannot be compared', (t) => {
  const { commit, builds } = repository(t);
  const head = commit('SPEC.md');
  assert.equal(builds(''), 1, 'first deployment of a branch');
  assert.equal(builds('0'.repeat(40)), 1, 'deployed commit outside the shallow clone');
  assert.equal(builds(head), 1, 'redeploy of the same commit');
});
