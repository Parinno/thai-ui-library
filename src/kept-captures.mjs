// Captures a run could not publish, packed for an Actions artifact so that keeping them needs no read of the bucket,
// whose refusal is the usual reason. The next run publishes them instead of capturing the sites again (ADR 0011).
// `work` is a run's scratch folder. Nothing here may need an installed package.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

export const KEPT_FILE = 'kept-captures.tar.gz';
// GitHub Free includes 500 MB of artifacts, shared by the owner's private repositories. Past it a job is refused,
// or billed where the account allows that.
export const KEPT_ARTIFACT_LIMIT_BYTES = 400 * 1024 ** 2;
// A live and a trial run are in separate concurrency groups and can be admitted at once, so neither takes the
// other's room: this much of the limit is the trial's.
export const KEPT_TRIAL_SHARE_BYTES = 100 * 1024 ** 2;
// The captures leave this much of their side free, for the marks that retire kept captures.
export const KEPT_MARK_ROOM_BYTES = 1024 ** 2;
// An artifact is counted as the zip GitHub wraps around the file, which adds this much at most to one file.
const ZIP_BYTES = 4096;
const META = 'kept.json';

// The state set is in the name, so captures made from an older state are never even downloaded. A trial's captures
// must never reach the live library.
const TRIAL_PREFIX = 'trial-kept-';
const prefix = (root) => (root ? TRIAL_PREFIX : 'kept-');
// A run's attempts share its artifacts and a name can be taken once in a run, so the workflow adds `.<attempt>`.
export const keptName = (root, set) => `${prefix(root)}captures-${set}`;
export const rejectedName = (root, id) => `${prefix(root)}rejected-${id}`;

// `room` is what has to stay free afterwards: a mark passes 0, since the room is there for it.
export function keptFits(artifacts, size, root, room = KEPT_MARK_ROOM_BYTES) {
  const held = artifacts.filter((a) => !a.expired);
  const bytes = (list) => list.reduce((sum, a) => sum + a.size_in_bytes, 0) + size + ZIP_BYTES;
  const trial = held.filter((a) => a.name.startsWith(TRIAL_PREFIX));
  if (root) return bytes(trial) <= KEPT_TRIAL_SHARE_BYTES - room && bytes(held) <= KEPT_ARTIFACT_LIMIT_BYTES - room;
  return bytes(held.filter((a) => !trial.includes(a))) <= KEPT_ARTIFACT_LIMIT_BYTES - KEPT_TRIAL_SHARE_BYTES - room;
}

const tar = (args) => promisify(execFile)('tar', args, { env: { ...process.env, COPYFILE_DISABLE: '1' } });

// `base` is the state set the run started from: the captures may be published on that one only.
export async function packKept({ work, out, base, seedRefreshedAt, folder }) {
  fs.writeFileSync(path.join(work, META), `${JSON.stringify({ base, captures: path.relative(work, out), seedRefreshedAt })}\n`);
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, KEPT_FILE);
  await tar(['-czf', file, '--exclude=*.log', '--exclude=*.lock', '--exclude=*.tmp', '-C', work, META, 'seed/queue.jsonl', 'state', path.relative(work, out)]);
  return file;
}

// Puts the kept queue and collector files in the place of the loaded ones, when they were made from `base`.
// Returns what the run needs to publish them, or null, leaving `work` as it was.
export async function unpackKept({ file, work, base }) {
  const { stdout } = await tar(['-xzOf', file, META]);
  const meta = JSON.parse(stdout);
  if (meta.base !== base) return null;
  for (const name of ['state', 'seed']) fs.rmSync(path.join(work, name), { recursive: true, force: true });
  await tar(['-xzf', file, '-C', work]);
  return { out: path.join(work, meta.captures), seedRefreshedAt: meta.seedRefreshedAt };
}

// The newest unexpired kept artifact of this branch, or null. An artifact of another branch or of a fork is never taken.
export function newestKept(artifacts, { name, branch }) {
  return artifacts
    .filter((a) => (a.name === name || a.name.startsWith(`${name}.`)) && !a.expired && a.workflow_run?.head_branch === branch
      && a.workflow_run.head_repository_id === a.workflow_run.repository_id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}

// The API answers an artifact with a redirect to a zip elsewhere; fetch drops the token on the way.
export async function downloadKept({ api, repository, token, id, folder }) {
  const response = await fetch(`${api || 'https://api.github.com'}/repos/${repository}/actions/artifacts/${id}/zip`, {
    headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'capture-workflow' },
    signal: AbortSignal.timeout(600_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} to the kept captures`);
  const zip = path.join(folder, 'kept.zip');
  fs.writeFileSync(zip, Buffer.from(await response.arrayBuffer()));
  const unzipped = path.join(folder, 'kept');
  await promisify(execFile)('unzip', ['-q', zip, '-d', unzipped]);
  return path.join(unzipped, KEPT_FILE);
}
