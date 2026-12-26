// The limits a scheduled run checks before it spends minutes or storage, when it raises the alarm, and how it
// points the collector at its state.
// The alert step imports this after a failed install, so nothing here may need an installed package.
import path from 'node:path';

export const FREE_TIER_LIMIT_BYTES = 9 * 1024 ** 3; // the free tier is 10 GB; stop a GB short
// A trial's key sees only trial/, so it gets a small share of its own. While an allowance object exists, open or not,
// every whole-bucket measure counts the trial as holding all of it (src/storage.mjs): a write the trial started may
// land at any later time, so only clearing trial/ gives the room back.
export const TRIAL_LIMIT_BYTES = 1024 ** 3;
export const TRIAL_ALLOWANCE_DAYS = 3;
export const TRIAL_ALLOWANCE_KEY = 'allowance.json'; // under trial/state/
// `bucketBytes` already counts one share for the trial; a second is kept, since the live store keeps growing.
export const hasTrialHeadroom = (bucketBytes) => bucketBytes + TRIAL_LIMIT_BYTES <= FREE_TIER_LIMIT_BYTES;

// A warning on the health issue at 8 GB (decimal, as Backblaze counts), before the stop at 9 GiB, so there is time to choose
// between more room and fewer pages.
export const STORAGE_WARN_BYTES = 8_000_000_000;
export const STORAGE_WARN_MARKER = '<!-- storage-warning -->';
// A run's capture time in a day, new sites and added pages together. The time a run has not spent on new sites goes to
// pages for sites already in the library.
export const CAPTURE_MINUTES = 36;
// Less than this left after the new sites is not worth opening a browser for.
export const MIN_BACKFILL_MINUTES = 4;
// The backfill without deepening took this long, as before.
export const LEGACY_BACKFILL_MINUTES = 12;
// The collector's hard stop comes this long after its time budget ends, for the page being taken at that moment.
export const WATCHDOG_GRACE_MINUTES = 1;

export const SKIP_IF_PUBLISHED_WITHIN_HOURS = 18;
// A private repository on a Free plan includes 2,000 Linux minutes a month, shared with CI.
export const MONTHLY_MINUTE_LIMIT = 1600;
// GitHub's standard runners, which every job here uses, are free in a public repository and draw nothing from that
// allowance. An internal repository is billed like a private one.
export const minutesAreLimited = (repository) => repository.visibility !== 'public';
export const ALERT_AFTER_HOURS = 48;
export const ALERT_REPEAT_HOURS = 24;
export const ALERT_MARKER = '<!-- capture-alert -->';
// A trial's comment must not stand in for a real alert.
export const TRIAL_ALERT_MARKER = '<!-- capture-alert-trial -->';
const HOUR = 3_600_000;
const BANGKOK = 7 * HOUR;

export const hoursSince = (iso, now) => (now - Date.parse(iso)) / HOUR;

// GitHub bills every job attempt rounded up to a whole minute, so jobs that run side by side each count.
// This run's attempt is not counted: it has only just started.
export function minutesOfJobs(jobs, { currentRunId = null, currentAttempt = 1, now = new Date(), since = new Date(0) } = {}) {
  return jobs
    .filter((job) => ['completed', 'in_progress'].includes(job.status) && job.conclusion !== 'skipped' && job.started_at
      && Date.parse(job.started_at) >= since.getTime()
      && !(String(job.run_id) === String(currentRunId) && (job.run_attempt ?? 1) === currentAttempt))
    .reduce((sum, job) => {
      const end = job.status === 'completed' ? Date.parse(job.completed_at) : now.getTime();
      return sum + Math.max(1, Math.ceil((end - Date.parse(job.started_at)) / 60_000));
    }, 0);
}

// Why this run should do nothing, or null. `force` is a person asking for a run now; it does not lift the cost limits.
// `minutes` is null when the repository's minutes are free and so were not counted.
export function skipReason({ pointer, minutes, bucketBytes, now, writer, force = false, limitBytes = FREE_TIER_LIMIT_BYTES }) {
  if (writer !== 'workflow') return `the library's writer is ${writer}, not the workflow`;
  if (!pointer) return 'no state has been handed over yet';
  if (minutes !== null && minutes >= MONTHLY_MINUTE_LIMIT) return `${minutes} workflow minutes used this month (limit ${MONTHLY_MINUTE_LIMIT})`;
  if (bucketBytes >= limitBytes) return `the bucket holds ${bucketBytes} bytes (limit ${limitBytes})`;
  if (!force && hoursSince(pointer.publishedAt, now) < SKIP_IF_PUBLISHED_WITHIN_HOURS) {
    return `new entries were published ${hoursSince(pointer.publishedAt, now).toFixed(1)} hours ago`;
  }
  return null;
}

// The minutes left for adding pages to sites already in the library, once the new sites took `spentMinutes`.
export const backfillMinutes = (spentMinutes, total = CAPTURE_MINUTES) => {
  const left = Math.floor(total - spentMinutes);
  return left >= MIN_BACKFILL_MINUTES ? left : 0;
};

// The Bangkok day a moment falls on, as 2026-12-26.
export const bangkokDay = (when) => new Date(when.getTime() + BANGKOK).toISOString().slice(0, 10);

// The capture minutes already taken today. `marker` is state/capture-day.json, written before a capture starts with the whole
// time it may use, and corrected when it ends; a run that died leaves its whole share counted, so a second slot never
// starts a fresh day's budget on a first slot whose use is unknown. Another day's marker counts for nothing.
export const minutesSpentToday = (marker, now) => (marker?.day === bangkokDay(now) ? Number(marker.minutes) || 0 : 0);
export const CAPTURE_DAY_KEY = 'capture-day.json'; // under state/

// The bucket is near its stop and the warning was not posted in the last day (comments are those of the last day).
export function storageWarningDue({ bucketBytes, comments, now, marker = STORAGE_WARN_MARKER }) {
  if (bucketBytes < STORAGE_WARN_BYTES) return false;
  return !comments.some((comment) => comment.body.includes(marker) && hoursSince(comment.created_at, now) < ALERT_REPEAT_HOURS);
}

// What one capture run did, for its summary: pages added to sites the library already had, and what it asked of the machine.
export function describeCollectorRun(run) {
  const pages = (run.sites ?? []).reduce((sum, site) => sum + Object.keys(site.captured ?? {}).length, 0);
  const sites = (run.sites ?? []).filter((site) => Object.keys(site.captured ?? {}).length).length;
  const r = run.resources;
  const machine = r ? `; ${run.maxInFlight ?? 0} sites at once at most (asked for ${run.concurrency ?? 1}) on ${r.cpus} CPUs and ${r.totalMiB} MiB: peak memory in use ${r.peakUsedMiB} MiB (least available ${r.minAvailableMiB}), peak CPU ${r.peakCpuPercent}%, peak load ${r.peakLoad1}` : '';
  return `${run.mode}: ${pages} pages from ${sites} of ${run.counts.selected} sites${machine}`;
}

// Once per week, on the first run at or after Monday 00:00 in Bangkok.
export function seedRefreshDue(lastIso, now) {
  if (!lastIso) return true;
  const local = new Date(now.getTime() + BANGKOK);
  const daysSinceMonday = (local.getUTCDay() + 6) % 7;
  const monday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - daysSinceMonday) - BANGKOK;
  return Date.parse(lastIso) < monday;
}

export function alertDue({ publishedAt, comments, now, afterHours = ALERT_AFTER_HOURS, marker = ALERT_MARKER }) {
  if (publishedAt && hoursSince(publishedAt, now) < afterHours) return false;
  return !comments.some((comment) => comment.body.includes(marker) && hoursSince(comment.created_at, now) < ALERT_REPEAT_HOURS);
}

// The collector marks a host as captured before its shots are recorded, and the runner then throws the shots away.
// A host with a shot that could not be recorded gets its earlier entry back, so a later run takes it again.
// A shot the library did not record (an error, or the same image as one it already holds) leaves its page untaken, so the
// page goes back to being a page to try. The pages of the same visit that were recorded stay, with the free allowance they
// used, and a site that lost no page keeps its state, a closed site included. A page one of whose sizes was recorded stays:
// the library lists it. A site left with nothing at all is dropped, so it is taken as a new site again.
// `taken` maps each shot file the run made to the address its shot ended on, which a redirect makes differ from the one asked for.
// The shot files the library did not take, from ingest's report. With deepening off, as before, only a shot ingest failed on.
// With it on, a shot ingest left out also counts when its image is already held (same bytes) or its file was missing: the page
// earned no part of the free 10.
export function unrecordedShots(ingest, deepening) {
  const notTaken = (shot) => shot.reason?.startsWith('same bytes') || shot.reason === 'shot file missing';
  return ingest.flatMap((part) => [...part.errors.map((error) => error.file), ...(deepening ? part.skipped.filter(notTaken).map((shot) => shot.file) : [])]);
}

// What the run did before deepening: every host with a shot that was not recorded gets its earlier entry back.
export function forgetFailedHostsAsBefore(ledger, before, files) {
  const next = { ...ledger };
  for (const host of new Set(files.map((file) => file.split('__')[0]))) {
    if (before[host]) next[host] = before[host];
    else delete next[host];
  }
  return next;
}

export function forgetFailedHosts(ledger, before, files, taken = new Map(files.map((file) => [file, null]))) {
  const next = { ...ledger };
  const lostPages = new Map();
  for (const file of files) {
    const [host, kind] = file.split('__');
    const sizes = [...taken.keys()].filter((shot) => shot.startsWith(`${host}__${kind}__`));
    if (sizes.every((shot) => files.includes(shot))) lostPages.set(`${host}\n${kind}`, { host, kind, sizes });
  }
  const byHost = Map.groupBy([...lostPages.values()], (page) => page.host);
  for (const [host, pages] of byHost) {
    const entry = next[host];
    if (!entry) continue;
    const lost = pages.filter(({ kind }) => entry.kinds?.[kind] && before[host]?.kinds?.[kind] !== entry.kinds[kind]);
    if (!lost.length) continue;
    const kinds = new Set(lost.map((page) => page.kind));
    // Only an address this run added, in the size that lost its page, goes: one the library held before stays known.
    const addedHere = (size) => new Set(lost.flatMap((page) => page.sizes.filter((shot) => shot.endsWith(`__${size}.jpg`)).flatMap((shot) => [taken.get(shot), entry.kinds[page.kind]]))
      .filter((url) => url && !before[host]?.addresses?.[size]?.includes(url)));
    const keptKinds = Object.fromEntries(Object.entries(entry.kinds).filter(([kind]) => !kinds.has(kind)));
    if (!Object.keys(keptKinds).length) {
      if (before[host]) next[host] = before[host]; else delete next[host];
      continue;
    }
    const { closedBy, ...rest } = entry;
    next[host] = {
      ...rest,
      kinds: keptKinds,
      ...(entry.layouts && { layouts: Object.fromEntries(Object.entries(entry.layouts).filter(([kind]) => !kinds.has(kind))) }),
      ...(entry.addresses && { addresses: Object.fromEntries(Object.entries(entry.addresses).map(([size, list]) => [size, list.filter((url) => !addedHere(size).has(url))])) }),
      complete: false,
    };
  }
  return next;
}

// A site that refuses the runner may still answer from Thailand, so it goes on its own list instead of the
// permanent quarantine: the collector appends to the Thai-connection list and only reads the others.
export function collectorEnv({ repo, work, out, mode, limit, watchdogMin, deadlineAt, concurrency = 1, deepen = false }) {
  const stateDir = path.join(work, 'state');
  return {
    MODE: mode,
    LIMIT: String(limit),
    WATCHDOG_MIN: String(watchdogMin),
    ...(deadlineAt !== undefined && { RUN_DEADLINE_AT: String(deadlineAt), WATCHDOG_AT: String(deadlineAt + WATCHDOG_GRACE_MINUTES * 60_000) }),
    SITE_CONCURRENCY: String(concurrency),
    DEEPEN: deepen ? 'on' : 'off',
    LOCK_WAIT_MIN: '0',
    MIN_FREE_GB: '5',
    CAPTURE_OUT: out,
    CAPTURE_STATE_DIR: stateDir,
    QUEUE_FILE: path.join(work, 'seed/queue.jsonl'),
    BLOCKLIST: [path.join(repo, 'data/blocklist.txt'), path.join(repo, 'data/quarantine.txt'), path.join(stateDir, 'quarantine.txt')].join(':'),
    QUARANTINE: path.join(stateDir, 'needs-thai-connection.txt'),
    PLAYWRIGHT_DIR: repo,
  };
}
