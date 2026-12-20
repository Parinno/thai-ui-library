# Collector launchd handoff

> **2026-12-20.** `scripts/capture-batch.mjs`, named below, is removed: it opened pages without honouring `robots.txt` and retried blocked ones with stealth. Scheduled or by hand, capture is `collector/collect.mjs`. The sections below are the 2026-11-07 handoff.

Written 2026-11-07, about 16:05 Bangkok. Branch `Parinno/collector-launchd`, local commits only. Nothing pushed.

## Stage

**Installed and loaded. The production job has not fired yet.** Its first run is due **2026-11-08 09:30 Asia/Bangkok** (the Mac's time zone is Asia/Bangkok).

| | |
|---|---|
| Pinned commit | `def3a15170eed254c8537e903dd20c2de9b3a15b` |
| Release dir (read-only) | `/Users/parin/thai-ui-library-collector/releases/def3a15170ee/` |
| Label | `com.parin.thai-ui-library.collector` |
| Plist | `/Users/parin/Library/LaunchAgents/com.parin.thai-ui-library.collector.plist` (staged copy in `~/thai-ui-library-collector/launchd/`) |
| launchd state | loaded in `gui/501`, `state = not running`, `runs = 0`, trigger `Hour 9 Minute 30` |
| Program | `/opt/homebrew/bin/node <release>/collector/collect.mjs`, every env var explicit in the plist |
| Production state | `~/thai-ui-library-data/state/` (does not exist yet; the first run creates it) |
| Production output | `~/thai-ui-library-data/captures/YYYY-MM-DD/` |
| Run records | `~/thai-ui-library-data/state/runs/<runId>.json` + `.log`, `last-run.json`, `last-success.json` |
| launchd stdout/stderr | `~/thai-ui-library-collector/logs/collector.out.log` / `collector.err.log` |

Check after 09:30:

```bash
launchctl print gui/501/com.parin.thai-ui-library.collector | grep -E 'state|runs|last exit'
cat ~/thai-ui-library-data/state/last-run.json
```

## What was built

The code lives in `collector/`. See `collector/README.md` for the status table, how to run it by hand, install and rollback.

- `collect.mjs` is built from main's `scripts/capture-batch.mjs` (a328eb6 safety plus the 520-site queue), not from the ticket-branch pipeline. It keeps these safeguards:
  - the cap of 50 sites
  - a 20 GB disk floor, checked at start and before every site
  - single-flight via the same `capture-batch.lock`, so the collector and `capture-batch` cannot overlap
  - the host ledger and same-day skip
  - quarantine after 3 strikes
  - atomic writes, now with fsync
- It adds:
  - a run record with a unique runId, start, end, a 30 s heartbeat, status, exit code and counts
  - statuses `success` 0, `failure` 1, `partial` 2, `empty` 3, `lock_contention` 4
  - a 300 min whole-run watchdog
  - a stable snapshot read of the queue (size and mtime unchanged, every line parses)
  - retries for transient errors only: 2 at most, backing off 10 s then 30 s
  - immediate quarantine on a denial: 401, 403, 407, 429 or 451, a block or challenge page, or robots.txt disallowing the home page
  - recovery after a hard kill: the next run marks a leftover `running` record as `failure`/`abandoned` and takes over the stale lock
- Removed from main's script: the stealth retry, meaning the `navigator.webdriver` override, the `AutomationControlled` flag and the 12 s extra wait.
- The collector writes nothing in the main checkout. It reads `~/thai-ui-library/data/seed/queue.jsonl`, `blocklist.txt` and `quarantine.txt`, and appends its own quarantines to `~/thai-ui-library-data/state/quarantine.txt`.
- It does not delete, blur, tag, embed, publish or refresh the gallery. The weekly seed refresh routine is unchanged.

Commits: `0ff3e2c` collector, `383a698` proofs, `def3a15` deploy script and README, plus this report.

## Acceptance evidence

Index: `/Users/parin/thai-ui-library-collector/acceptance/EVIDENCE.md`. Each proof has its own `out/` and `state/` under `~/thai-ui-library-collector/acceptance/`. Production state and the corpus were never touched: `~/thai-ui-library-data/captures` still holds only `dry-run-20261106`.

**launchd-fired**, pinned release, LIMIT=1 every 240 s, separate state. Afterwards I booted it out, and `launchctl` showed `runs = 3`, `last exit code = 0`:

| runId | status | exit | host | skipped.captured |
|---|---|---|---|---|
| 20261107T154238+0700-4493-0c4cb8 | success | 0 | finnomena.com | 0 |
| 20261107T155003+0700-9933-fbc852 | success | 0 | set.or.th | 1 |
| 20261107T155643+0700-13829-fc26d8 | success | 0 | settrade.com | 2 |

**Worktree build** (`collector/acceptance/run-proofs.sh`, folder `02-proofs-dev/`):

| Proof | Result |
|---|---|
| real LIMIT=2 (`01-real-limit2`) | success 0, 2 captured |
| progression | two LIMIT=1 runs took finnomena.com, then set.or.th |
| lock | first run success 0; second run `lock_contention` 4, naming the holder's pid and runId; lock released afterwards |
| SIGTERM after site 1 of 2 | `partial` 2 (`signal SIGTERM`); the resume run the same day took set.or.th, success 0 |
| SIGKILL mid-site | the lock and a `running` record were left behind; the next run marked that record `failure`/`abandoned`, took over the lock and captured, success 0 |
| disk floor at start | `failure` 1, `low_disk_at_start`, no shots dir created |
| disk floor mid-run (4 GiB ballast written after site 1) | `partial` 2, `low_disk_mid_run: 191.7 GB < 193.72 GB`, so not success |
| denied (local 403, 503, challenge) | `failure` 1. The 403 and challenge hosts got 1 attempt each and were quarantined at once; the 503 host got 3 attempts, then 1 strike. A second run the same day was `empty` 3, with 2 quarantined and 1 done today |
| empty | `empty` 3 |
| watchdog 1.5 min | `failure` 1, `watchdog: run exceeded 1.5 min` (first site not finished) |

No orphaned Chromium was left after the SIGKILL proof.

## Rollback

```bash
launchctl bootout gui/501/com.parin.thai-ui-library.collector
rm ~/Library/LaunchAgents/com.parin.thai-ui-library.collector.plist
```

That leaves captures, the ledger, strike counts and quarantine in place. To switch to another commit, run `collector/deploy.sh <commit>`, then boot out, copy the plist and bootstrap again.

## Open items for the parent

1. **The Grok Bot daily routine fires at 09:30 too.** Both runs take the same lock, so they cannot overlap: whichever starts second gets `lock_contention` (collector, exit 4) or "another run holds" (`capture-batch`, exit 1). I did not pause the routine; that is the parent's decision once the collector is verified. The weekly refresh and session-watch are untouched.
2. **Quarantines are split.** `capture-batch` does not read the collector's quarantine file (`~/thai-ui-library-data/state/quarantine.txt`). While both run, `capture-batch` may retry a host the collector already quarantined.
3. **User agents.** Like main, the collector sends a realistic Chrome or iPhone user agent and Thai locale, which the mobile layouts need. Webdriver masking is gone, but whether a custom UA is acceptable is still a policy call.
4. **Things outside the pin.** Node comes from `/opt/homebrew/bin/node` (v26.9.0 today) and Playwright 1.65.0 from `~/thai-ui-library-data/tooling`. A brew upgrade or tooling change alters what runs; each run record logs `node` and `playwright`.
5. **The watchdog was only proven before the first site finished,** which gives `failure`. A watchdog stop after some captures goes through the same stop path as the SIGTERM `partial` proof.
6. **If the Mac is asleep at 09:30,** launchd runs the job when it wakes. If it is off, the run is skipped.
7. **Acceptance output takes about 130 MB** under `~/thai-ui-library-collector/acceptance/`. It is safe to delete once reviewed; I left it in place.
