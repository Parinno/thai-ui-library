# Collector

The daily capture run, fired by launchd on this Mac. Plain Node and Playwright; no bot or model takes part in a run. It grew out of `scripts/capture-batch.mjs` (cap 50, disk floor, lock, ledger, same-day skip, 3-strike quarantine) and adds a run record per run, a watchdog, retries for transient errors only, and immediate quarantine for sites that refuse us. It has no stealth mode: a blocked site gets recorded and skipped.

It only captures. Blur, tagging, embeddings, publishing and gallery refresh happen elsewhere. The weekly seed refresh (`scripts/refresh-seed-queue.mjs`) owns the live queue, `~/thai-ui-library-data/seed/queue.jsonl`, and the collector reads that file as one stable snapshot. The Grok Bot routines are retired (2026-11-07); launchd runs both the daily capture and the weekly seed refresh.

## Files

| Path | What |
|------|------|
| `collect.mjs` | One run: guards, queue snapshot, site loop, run record |
| `page-capture.mjs` | Captures one page (from `capture-batch.mjs`, stealth removed) |
| `deploy.sh <commit>` | Pins a commit (collector, seed refresh scripts, `npm ci --omit=dev`) into `~/thai-ui-library-collector/releases/<sha12>/` and renders the plists for the collector and the weekly seed refresh |
| `acceptance/run-proofs.sh` | Failure, lock, interruption and disk proofs, each with its own state |

## Status

Each run writes `<state>/runs/<runId>.json` (plus `<runId>.log`), updates `<state>/last-run.json`, and on success `<state>/last-success.json`. Its heartbeat refreshes every 30 s.

| Status | Exit | When |
|--------|------|------|
| `success` | 0 | every selected site captured |
| `failure` | 1 | nothing captured: disk under the floor at start, every site failed, a crash, or the watchdog or a signal stopped it before the first site finished |
| `partial` | 2 | some sites captured but others failed, or the run stopped early (disk under the floor mid-run, watchdog, signal) |
| `empty` | 3 | nothing left to capture |
| `lock_contention` | 4 | another collector or `capture-batch` run holds the lock |

If a run is killed with no chance to clean up, its record stays `running`. The next run that gets the lock marks it `failure` with reason `abandoned`.

Denied (401, 403, 407, 429, 451, a block or challenge page, or robots.txt disallowing the home page): the collector stops that site, takes no retry, and quarantines the host. Transient (network error, timeout, 5xx): it retries at most twice, after 10 s and then 30 s, then records a strike. A host is quarantined on its third strike.

## Run by hand

```bash
CAPTURE_OUT=/tmp/c/out CAPTURE_STATE_DIR=/tmp/c/state LIMIT=1 \
  QUEUE_FILE=~/thai-ui-library-data/seed/queue.jsonl node collector/collect.mjs
```

## Install, check, roll back

```bash
collector/deploy.sh <commit>                      # pin + render plists; loads nothing
L=com.parin.thai-ui-library.collector
cp ~/thai-ui-library-collector/launchd/$L.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/$L.plist
launchctl print gui/$(id -u)/$L | grep -E 'state|last exit|runs'
cat ~/thai-ui-library-data/state/last-run.json
```

The weekly seed refresh installs the same way, with label `com.parin.thai-ui-library.seed-refresh` (Monday 10:00; logs `~/thai-ui-library-collector/logs/seed-refresh.{out,err}.log`). Do not `kickstart` it to test; run `node scripts/refresh-seed-queue.mjs --queue <copy>` on a copy instead.

Moving the collector to a new queue path means re-rendering its plist with `deploy.sh`, then `bootout` and `bootstrap`. Do that only when no run is in progress.

Roll back to an earlier release: run `deploy.sh <older commit>`, then `bootout`, copy, and `bootstrap` again. To remove the job:

```bash
launchctl bootout gui/$(id -u)/$L
rm ~/Library/LaunchAgents/$L.plist
```

Neither step touches captures, the ledger, strike counts or quarantine.

launchd uses the Mac's time zone, which must be Asia/Bangkok. If the Mac is asleep at 09:30, launchd starts the run when it wakes.
