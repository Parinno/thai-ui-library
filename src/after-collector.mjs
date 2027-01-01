// Runs the data service after the collector, without a hand-run.
// Input is the collector's own contract (collector/collect.mjs): one run record per run in <state>/runs/<runId>.json,
// written atomically, with status, endedAt, counts.captured and config.{out, blocklists, quarantine};
// <state>/capture-batch.lock exists while a collector run holds the lock.
// This module only reads the collector's files. Its own state is one status file it replaces atomically.
import path from 'node:path';

export const FINISHED_WITH_SHOTS = ['success', 'partial'];
export const MAX_ATTEMPTS = 8;
const FIRST_RETRY_MIN = 10;
const LONGEST_RETRY_MIN = 60;

// The label stored in capture_id. The collector's default folder is captures/<YYYY-MM-DD>; a folder named "out"
// (acceptance runs) is labelled by its parent instead.
export function captureNameOf(out) {
  const base = path.basename(out);
  return base === 'out' ? path.basename(path.dirname(out)) : base;
}

export function retryDelayMinutes(attempts) {
  return Math.min(LONGEST_RETRY_MIN, FIRST_RETRY_MIN * 2 ** (attempts - 1));
}

// Pure: which capture folders to process now. Runs sharing a folder (several runs on one day) go together.
// excludedShotFolders: folders already in the library another way (the sample's source); never processed.
export function planWork({ runs, status, now, busy, excludedShotFolders = [] }) {
  const excluded = new Set(excludedShotFolders.map((folder) => path.resolve(folder)));
  const folders = new Map();
  const notes = [];
  for (const run of runs) {
    const seen = status.runs[run.runId];
    if (seen && ['done', 'done_with_problems', 'gave_up', 'excluded', 'nothing_to_do'].includes(seen.state)) continue;
    if (run.status === 'running' || !run.endedAt) continue;
    if (!FINISHED_WITH_SHOTS.includes(run.status) || !(run.counts?.captured > 0)) {
      notes.push({ runId: run.runId, state: 'nothing_to_do', reason: `collector status ${run.status}, captured ${run.counts?.captured ?? 0}` });
      continue;
    }
    const out = path.resolve(run.config.out);
    if (excluded.has(path.join(out, 'shots'))) {
      notes.push({ runId: run.runId, state: 'excluded', reason: 'folder already in the library (KNOWN_SHOTS)' });
      continue;
    }
    if (seen?.nextTryAt && new Date(seen.nextTryAt) > now) continue;
    if (!folders.has(out)) folders.set(out, { out, name: captureNameOf(out), runIds: [], blocklists: new Set(), quarantine: new Set() });
    const folder = folders.get(out);
    folder.runIds.push(run.runId);
    for (const file of run.config.blocklists ?? []) folder.blocklists.add(file);
    if (run.config.quarantine) folder.quarantine.add(run.config.quarantine);
  }
  if (busy) return { work: [], waiting: [...folders.values()].flatMap((folder) => folder.runIds), notes };
  return { work: [...folders.values()].map((folder) => ({ ...folder, blocklists: [...folder.blocklists], quarantine: [...folder.quarantine] })), waiting: [], notes };
}

// Pure: what one `data-service run` exit means for the runs it covered.
//   0                                   -> done
//   4 (lock held, or not the writer)     -> try again next tick, not counted as an attempt
//   1 with only failed blurs            -> done_with_problems: those Versions stay 'failed' and are never public
//   anything else                       -> counted attempt, retried with backoff, gave_up after MAX_ATTEMPTS
export function classifyOutcome({ exitCode, report }) {
  if (exitCode === 0) return { result: 'done' };
  if (exitCode === 4) return { result: 'later', reason: 'data-service lock held, or this machine is not the writer' };
  if (exitCode === 1 && report?.upload?.error) return { result: 'retry', reason: `upload failed: ${report.upload.error}` };
  if (exitCode === 1 && report) {
    const ingestErrors = (report.ingest ?? []).reduce((sum, r) => sum + r.errors.length, 0);
    const stillPending = report.blur?.stillPending ?? 0;
    if (ingestErrors === 0 && stillPending === 0 && report.publish) {
      const problems = [];
      if (report.blur?.failed) problems.push(`${report.blur.failed} blur failed (kept private)`);
      const cleanupErrors = report.cleanup?.error ?? (report.cleanup?.errors?.length ? `${report.cleanup.errors.length} files not deleted` : null);
      if (cleanupErrors) problems.push(`cleanup: ${cleanupErrors}`);
      return { result: 'done_with_problems', reason: problems.join('; ') || 'exit 1 with nothing to report' };
    }
    return { result: 'retry', reason: `${ingestErrors} ingest errors, ${stillPending} blur still pending` };
  }
  return { result: 'retry', reason: `exit ${exitCode}` };
}

// Pure: the status entries after an outcome.
export function recordOutcome(status, runIds, outcome, { now, summary = null, out, name }) {
  for (const runId of runIds) {
    const before = status.runs[runId] ?? { attempts: 0 };
    if (outcome.result === 'later') {
      status.runs[runId] = { ...before, out, name, state: 'waiting', lastNote: outcome.reason, lastTriedAt: now.toISOString() };
      continue;
    }
    const attempts = before.attempts + 1;
    const entry = { ...before, out, name, attempts, lastTriedAt: now.toISOString(), lastError: null, nextTryAt: null, summary };
    if (outcome.result === 'retry') {
      entry.lastError = outcome.reason;
      if (attempts >= MAX_ATTEMPTS) entry.state = 'gave_up';
      else {
        entry.state = 'retrying';
        entry.nextTryAt = new Date(now.getTime() + retryDelayMinutes(attempts) * 60_000).toISOString();
      }
    } else {
      entry.state = outcome.result;
      entry.lastError = outcome.reason ?? null;
      entry.finishedAt = now.toISOString();
    }
    status.runs[runId] = entry;
  }
  return status;
}

// Short, secret-free digest of a data-service report for the status file.
export function summarize(report) {
  if (!report) return null;
  const ingest = report.ingest ?? [];
  return {
    newVersions: ingest.reduce((sum, r) => sum + r.newVersions, 0),
    alreadyIngested: ingest.reduce((sum, r) => sum + r.alreadyIngested, 0),
    skipped: ingest.reduce((sum, r) => sum + r.skipped.length, 0),
    ingestErrors: ingest.reduce((sum, r) => sum + r.errors.length, 0),
    blur: report.blur ? { done: report.blur.done, failed: report.blur.failed, stillPending: report.blur.stillPending, facesBlurred: report.blur.facesBlurred } : null,
    icons: report.icons ? { added: report.icons.added.length, failed: report.icons.failed.length } : null,
    cleanup: report.cleanup && !report.cleanup.error
      ? { dryRun: report.cleanup.dryRun, rawFiles: report.cleanup.raw.files, shotFiles: report.cleanup.shots.files, bytesFreed: report.cleanup.bytesFreed, errors: report.cleanup.errors.length }
      : null,
    publish: report.publish ? { screens: report.publish.screens, fromDataService: report.publish.fromDataService, keptFromBefore: report.publish.keptFromBefore, sameImageAsExisting: report.publish.sameImageAsExisting } : null,
  };
}
