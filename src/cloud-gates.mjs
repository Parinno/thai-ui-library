// The limits a scheduled run checks before it spends minutes or storage, when it raises the alarm, and how it
// points the collector at its state.
// The alert step imports this after a failed install, so nothing here may need an installed package.
import path from 'node:path';

export const FREE_TIER_LIMIT_BYTES = 9 * 1024 ** 3; // the free tier is 10 GB; stop a GB short
// A trial's key sees only trial/, so it gets a small share of its own. That share is granted only by a key that sees
// the whole bucket while no live write is under way and finds room for twice it, since the live store keeps growing.
export const TRIAL_LIMIT_BYTES = 1024 ** 3;
export const TRIAL_ALLOWANCE_DAYS = 3;
export const TRIAL_ALLOWANCE_KEY = 'allowance.json'; // under trial/state/
// A trial starts no write after its allowance ends; this long after, one it had already started has finished.
export const TRIAL_WRITE_GRACE_MINUTES = 15;
export const hasTrialHeadroom = (bucketBytes) => bucketBytes + 2 * TRIAL_LIMIT_BYTES <= FREE_TIER_LIMIT_BYTES;

// The live side's limit. While a trial may be writing, it leaves room for what the trial has yet to add, so both stay under
// the one ceiling. `at(prefix)` is a storage that reads and measures that prefix.
export async function liveLimitBytes(at, now = new Date()) {
  const object = await at('trial/state/').getObject(TRIAL_ALLOWANCE_KEY);
  if (!object || !(Date.parse(JSON.parse(object.bytes.toString('utf8')).until) + TRIAL_WRITE_GRACE_MINUTES * 60_000 > now.getTime())) return FREE_TIER_LIMIT_BYTES;
  return FREE_TIER_LIMIT_BYTES - Math.max(0, TRIAL_LIMIT_BYTES - await at('trial/').bucketBytes());
}

export const SKIP_IF_PUBLISHED_WITHIN_HOURS = 18;
// A private repository on a Free plan includes 2,000 Linux minutes a month, shared with CI.
export const MONTHLY_MINUTE_LIMIT = 1600;
export const ALERT_AFTER_HOURS = 48;
export const ALERT_REPEAT_HOURS = 24;
export const ALERT_MARKER = '<!-- capture-alert -->';
// A trial's comment must not stand in for a real alert.
export const TRIAL_ALERT_MARKER = '<!-- capture-alert-trial -->';
const HOUR = 3_600_000;
const BANGKOK = 7 * HOUR;

export const hoursSince = (iso, now) => (now - Date.parse(iso)) / HOUR;

// GitHub bills each job attempt rounded up to a whole minute; the capture workflow is one job per attempt.
// `runs` holds one entry per attempt. This attempt is not counted: it has only just started.
export function minutesOfRuns(runs, { currentRunId = null, currentAttempt = 1, now = new Date(), since = new Date(0) } = {}) {
  return runs
    .filter((run) => ['completed', 'in_progress'].includes(run.status) && run.run_started_at
      && Date.parse(run.run_started_at) >= since.getTime()
      && !(String(run.id) === String(currentRunId) && (run.run_attempt ?? 1) === currentAttempt))
    .reduce((sum, run) => {
      const end = run.status === 'completed' ? Date.parse(run.updated_at) : now.getTime();
      return sum + Math.max(1, Math.ceil((end - Date.parse(run.run_started_at)) / 60_000));
    }, 0);
}

// Why this run should do nothing, or null. `force` is a person asking for a run now; it does not lift the cost limits.
export function skipReason({ pointer, minutes, bucketBytes, now, writer, force = false, limitBytes = FREE_TIER_LIMIT_BYTES }) {
  if (writer !== 'workflow') return `the library's writer is ${writer}, not the workflow`;
  if (!pointer) return 'no state has been handed over yet';
  if (minutes >= MONTHLY_MINUTE_LIMIT) return `${minutes} workflow minutes used this month (limit ${MONTHLY_MINUTE_LIMIT})`;
  if (bucketBytes >= limitBytes) return `the bucket holds ${bucketBytes} bytes (limit ${limitBytes})`;
  if (!force && hoursSince(pointer.publishedAt, now) < SKIP_IF_PUBLISHED_WITHIN_HOURS) {
    return `new entries were published ${hoursSince(pointer.publishedAt, now).toFixed(1)} hours ago`;
  }
  return null;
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
export function forgetFailedHosts(ledger, before, files) {
  const next = { ...ledger };
  for (const host of new Set(files.map((file) => file.split('__')[0]))) {
    if (before[host]) next[host] = before[host];
    else delete next[host];
  }
  return next;
}

// A site that refuses the runner may still answer from Thailand, so it goes on its own list instead of the
// permanent quarantine: the collector appends to the Thai-connection list and only reads the others.
export function collectorEnv({ repo, work, out, mode, limit, watchdogMin }) {
  const stateDir = path.join(work, 'state');
  return {
    MODE: mode,
    LIMIT: String(limit),
    WATCHDOG_MIN: String(watchdogMin),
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
