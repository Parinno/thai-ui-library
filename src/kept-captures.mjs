// Captures a run could not publish, packed for an Actions artifact so that keeping them needs no read of the bucket,
// whose refusal is the usual reason. The next run publishes them instead of visiting the sites again (ADR 0011).
// `work` is a run's scratch folder. Nothing here may need an installed package.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

export const KEPT_FILE = 'kept-captures.tar.gz';
// GitHub Free includes 500 MB of artifacts, shared by the owner's private repositories. Past it a job is refused,
// or billed where the account allows that.
export const KEPT_ARTIFACT_LIMIT_BYTES = 400 * 1024 ** 2;
const META = 'kept.json';

// A trial's captures must never reach the live library.
export const keptName = (root) => (root ? 'kept-captures-trial' : 'kept-captures');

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
    .filter((a) => a.name === name && !a.expired && a.workflow_run?.head_branch === branch
      && a.workflow_run.head_repository_id === a.workflow_run.repository_id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
}
