// Reads the collector's state folder (collector/collect.mjs writes it): one run record per run in runs/, and the lock file while a run holds it.
import path from 'node:path';
import fs from 'node:fs';
import { readJson } from './json-file.mjs';
import { isAlive } from './pid-lock.mjs';

// The collector is busy while its lock file names a live process. Read only; never removed here.
export function collectorBusy(collectorStateDir) {
  let holder;
  try {
    holder = JSON.parse(fs.readFileSync(path.join(collectorStateDir, 'capture-batch.lock'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    return { pid: null, note: 'lock file unreadable' };
  }
  return holder && isAlive(holder.pid) ? holder : null;
}

// Every run record that has a runId, in file-name order. Temporary .tmp files of a write in progress do not end in .json.
export function collectorRuns(collectorStateDir) {
  const dir = path.join(collectorStateDir, 'runs');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => readJson(path.join(dir, file), null))
    .filter((run) => run && run.runId);
}
