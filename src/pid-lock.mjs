// One process at a time, by a lock file that names its holder's pid. The file is created with O_EXCL, so two starts cannot both
// take it. A file whose pid is no longer alive is stale and is replaced.
import fs from 'node:fs';
import path from 'node:path';

export function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

// A lock file that is missing or unreadable has no holder to show.
function readHolder(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// Takes the lock for this process, writing { pid, ...details } into it. Returns { ok: true }, or { ok: false, holder } when a live
// process holds it. onStale(holder) runs before a dead holder's file is removed.
export function acquireLock(file, details = {}, { onStale } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, ...details }));
      fs.closeSync(fd);
      return { ok: true };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const holder = readHolder(file);
      if (holder && isAlive(holder.pid)) return { ok: false, holder };
      onStale?.(holder);
      fs.rmSync(file, { force: true });
    }
  }
  return { ok: false, holder: null };
}

// Removes the lock only when this process wrote it.
export function releaseLock(file) {
  try {
    if (readHolder(file)?.pid === process.pid) fs.unlinkSync(file);
  } catch {}
}
