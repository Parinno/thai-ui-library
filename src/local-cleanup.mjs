// Frees local disk once the images are safely on Backblaze B2. Two kinds of local copy are deleted, and only when
// every check passes; anything that cannot be confirmed is kept and counted under its reason.
//   storage/raw/<sha256>.jpg      the whole-page shot. Deleted when every Version cut from it is 'done' and both its
//                                 full and public images are on B2 with the same size as the local file.
//   captures/<date>/shots/*.jpg   the collector's shots. Deleted for a day before today (Bangkok) when every collector
//                                 run that captured shots into the folder is 'done' in the after-collector status.
//                                 A run that captured nothing does not block deletion: after-collector state
//                                 nothing_to_do, or counts.captured === 0 on a run that has ended (endedAt set and
//                                 status is not running). A live run starts at captured 0 and still blocks. A positive
//                                 captured count still has to be 'done', even if the status says nothing_to_do.
// Published images do not have to be on this Mac. A key listed on B2 is enough when the local file is already
// gone (the key is the sha256 of the bytes). When the local file is still here, its size must match the listing.
// results.json and other small files in a capture folder are never touched. This does not delete the staging directory.
import fs from 'node:fs';
import path from 'node:path';
import { stagedKeysMissingFromListing } from './published-catalog.mjs';

const DATE_FOLDER = /^\d{4}-\d{2}-\d{2}$/;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

export const bangkokDate = (now) => new Date(now.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);

const emptyPart = () => ({ files: 0, bytes: 0, kept: {} });

function keep(part, reason) {
  part.kept[reason] = (part.kept[reason] ?? 0) + 1;
}

function remove(part, file, size, { dryRun, errors }) {
  if (!dryRun) {
    try {
      fs.unlinkSync(file);
    } catch (error) {
      errors.push({ file, error: error.message });
      return;
    }
  }
  part.files++;
  part.bytes += size;
}

async function rawShots(db, onBucket, { storageDir, storeDir, dryRun, errors }) {
  const part = emptyPart();
  const rawDir = path.join(storageDir, 'raw');
  if (!fs.existsSync(rawDir)) return part;

  const { rows } = await db.query(
    `SELECT image_key_full AS raw_key, blur_state, image_key_blurred, image_key_public
       FROM screen_version WHERE capture_id IS NOT NULL AND image_key_full LIKE 'raw/%'`,
  );
  const versionsByRaw = new Map();
  for (const row of rows) versionsByRaw.set(row.raw_key, [...(versionsByRaw.get(row.raw_key) ?? []), row]);

  const sameSizeOnBucket = (key) => {
    const there = onBucket.get(key);
    if (!there) return 'image not on B2';
    const local = path.join(storeDir, key);
    if (!fs.existsSync(local)) return null;
    return fs.statSync(local).size === there.size ? null : 'image size differs from B2';
  };

  for (const name of fs.readdirSync(rawDir)) {
    if (!name.endsWith('.jpg')) continue;
    const file = path.join(rawDir, name);
    const versions = versionsByRaw.get(`raw/${name}`);
    if (!versions) {
      keep(part, 'no Version in the database');
      continue;
    }
    if (versions.some((version) => version.blur_state !== 'done' || !version.image_key_blurred || !version.image_key_public)) {
      keep(part, 'a Version is not done');
      continue;
    }
    const problem = versions.flatMap((version) => [version.image_key_blurred, version.image_key_public]).map(sameSizeOnBucket).find(Boolean);
    if (problem) {
      keep(part, problem);
      continue;
    }
    remove(part, file, fs.statSync(file).size, { dryRun, errors });
  }
  return part;
}

// A backfill that exits with captured 0 is recorded as nothing_to_do and shares the day's folder.
// It added no shots, so it must not pin the folder after the run that did capture them is done.
// A positive captured count wins over a contradictory nothing_to_do: those shots still have to be uploaded.
// captured starts at 0 while a run is still going, so 0 counts as nothing only after the run has ended.
function runHasEnded(run) {
  return Boolean(run?.endedAt) && run.status !== 'running';
}

function capturedNothing(run, statusEntry) {
  const captured = run?.counts?.captured;
  if (typeof captured === 'number' && captured > 0) return false;
  if (run?.status === 'running') return false;
  if (statusEntry?.state === 'nothing_to_do') return true;
  return captured === 0 && runHasEnded(run);
}

function captureShots({ capturesDir, runs, status, now, knownShotFolders, dryRun, errors }) {
  const part = { ...emptyPart(), folders: [] };
  if (!fs.existsSync(capturesDir)) return part;
  const today = bangkokDate(now);
  const known = new Set(knownShotFolders.map((folder) => path.resolve(folder)));
  const statusRuns = status.runs ?? {};

  for (const name of fs.readdirSync(capturesDir).filter((entry) => DATE_FOLDER.test(entry)).sort()) {
    const folder = path.join(capturesDir, name);
    const shotsDir = path.join(folder, 'shots');
    if (known.has(path.resolve(shotsDir)) || !fs.existsSync(shotsDir)) continue;
    const shots = fs.readdirSync(shotsDir).filter((file) => file.endsWith('.jpg'));
    if (shots.length === 0) continue;

    let reason = null;
    const folderRuns = runs.filter((run) => run.config?.out && path.resolve(run.config.out) === path.resolve(folder));
    const capturing = folderRuns.filter((run) => !capturedNothing(run, statusRuns[run.runId]));
    if (name >= today) reason = 'today or later';
    else if (folderRuns.length === 0) reason = 'no collector run record for the folder';
    else if (capturing.some((run) => statusRuns[run.runId]?.state !== 'done')) reason = 'a collector run is not done';
    if (reason) {
      part.folders.push({ folder: name, kept: reason, shots: shots.length });
      shots.forEach(() => keep(part, reason));
      continue;
    }
    let freed = 0;
    for (const file of shots) {
      const full = path.join(shotsDir, file);
      const size = fs.statSync(full).size;
      remove(part, full, size, { dryRun, errors });
      freed += size;
    }
    part.folders.push({ folder: name, deleted: shots.length, bytes: freed });
  }
  return part;
}

// bucket: { list() -> [{ key, size }] } scoped to the published prefix. status: the after-collector status file.
// runs: the collector's run records. Call it only after an upload that succeeded in the same run.
// `listed` is that listing when the caller already has it; pass it so this does not list the prefix again.
export async function cleanupLocalCopies({ db, bucket, storageDir, storeDir, capturesDir, runs, status, now = new Date(), knownShotFolders = [], dryRun = false, listed = null }) {
  const onBucket = listed ?? new Map((await bucket.list()).map((object) => [object.key, object]));
  const stagedMissing = stagedKeysMissingFromListing(storeDir, onBucket);
  if (stagedMissing.length) {
    const sample = stagedMissing.slice(0, 3).join(', ');
    throw new Error(`refusing cleanup: ${stagedMissing.length} staged image(s) are not on B2 (${sample}).`);
  }
  const errors = [];
  const raw = await rawShots(db, onBucket, { storageDir, storeDir, dryRun, errors });
  const shots = captureShots({ capturesDir, runs, status, now, knownShotFolders, dryRun, errors });
  return { dryRun, raw, shots, bytesFreed: raw.bytes + shots.bytes, errors };
}
