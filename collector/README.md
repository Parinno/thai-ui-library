# Collector

The daily run is on GitHub Actions: `.github/workflows/capture.yml` calls this collector (`SPEC.md`, ADR 0011). The launchd jobs described below are the Mac fallback and stay off while the workflow publishes.

The daily capture runs, fired by launchd on this Mac. Plain Node and Playwright; no bot or model takes part in a run. It has a cap of 50 sites, a disk floor, a lock, a host ledger, a same-day skip, a 3-strike quarantine, a run record per run, a watchdog, retries for transient errors only, and immediate quarantine for sites that refuse us. It has no stealth mode: a blocked site gets recorded and skipped.

It only captures. Blur, tagging, embeddings, publishing and gallery refresh happen elsewhere. The weekly seed refresh (`scripts/refresh-seed-queue.mjs`) owns the live queue, `~/thai-ui-library-data/seed/queue.jsonl`, and the collector reads that file as one stable snapshot. The Grok Bot routines are retired (2026-11-07); launchd runs the two daily capture jobs and the weekly seed refresh.

## Two jobs

`MODE` is required. Each job takes up to `LIMIT` sites (default 15, at most 50) and adds at most 10 pages to each a visit, on desktop and mobile, until a site has 30; a backfill adds at most 10 pages in all to a site already held (`deepenFrom`, `FREE_EXTRA_PAGES`). `SITE_CONCURRENCY` (1 to 3, default 1) captures that many sites at once; one site's pages are still taken one at a time. With others running, a site waits to start while `MIN_AVAILABLE_MIB` (default 1200) is not available (macOS counts inactive memory as used, so lower it there). The run record's `resources` holds the peak memory, CPU and load of the run. With `DEEPEN=on` a site's round is not cut by its share of the run's time in a backfill. The run's end is `RUN_DEADLINE_AT` (epoch milliseconds), or `RUN_BUDGET_MIN` counted from the program's start, setup and browser launch included; without either, the watchdog's end less a margin. No page starts in the last 200 seconds of it, and no capture or retry with under 120 seconds left.

| Mode | Label | Runs | Takes |
|------|-------|------|-------|
| `new` | `com.parin.thai-ui-library.collector` | 06:00 | sites in `data/site-editions.tsv` not yet captured from their address there, then queue hosts that are not in the ledger yet |
| `backfill` | `com.parin.thai-ui-library.collector-backfill` | 07:00 | ledger hosts that are not complete; captures only pages they do not have. Without `DEEPEN=on` (the default) the one backfilled longest ago first; with it, fewest backfills first, then most addresses left to try, and at most 10 more pages in all to a site already held |

## Which pages a visit takes

The home page comes first, then one page per page kind, in this order: `fund` (product list), `product` (one product page), `pricing`, `account` (open an account, get started), `faq`, `contact`, `news` (news or blog list), `article` (one article), `about`, `careers`, `promotions`. `fund` and `account` keep their old names because Screens already exist under them. Links in the header, nav and footer win over body links; Thai and English text and paths both match. Sign-in, register, PDF, other-host and robots.txt-disallowed links are never opened, nor are cookie, privacy or terms pages.

Then come the empty pages, then pages found in links and the sitemap, kept only when their layout is new. `SPEC.md` (Capture) has the rules and the limits.

The two jobs share one lock and one state folder. The 07:00 job waits for the lock (checks every 60 s, up to 4 h, `LOCK_WAIT_MIN`) and then runs; if the wait runs out it logs why and exits `lock_contention`. Both write to the same `captures/<date>` folder and have different run IDs, so the after-collector picks each run up on its own.

### Ledger

`state/captured-hosts.json`, one entry per host: `capturedOn`, `out`, `runId`, `kinds` (`{ name: url }` of the pages kept: a page kind, `not-found`, `empty-cart` or `page-<hash of the address>`), `layouts` (`{ name: hashes }` of each kept page's large blocks), `tried` (addresses opened and not wanted), `addresses` (final addresses already kept, per size), `complete`, `edition` (the address from `data/site-editions.tsv` it was captured from), `closedBy` (why it is complete: `ceiling`, `no-links`, `no-new-layout`, `idle`), `moreToTry` (addresses left to open, once the sitemap was read), and after a backfill `backfillRuns`, `idleRounds` and `lastBackfillOn`; `reopenedOn` and `earlierBackfillRuns` on a site opened again.

- Entries from before kinds existed are migrated on the first run: the kinds are read from the `results.json` of the folder in `out` (a kind counts when any viewport has a good shot). The pages are in `kinds` by URL, so a backfill never captures a page again, even under another kind. An old entry whose folder cannot be read stops the run instead of being guessed.
- Entries from before layouts were kept are read as they are: their pages are not opened again, and the home page's layout is added by the next backfill.
- A host is `complete` when it has 30 pages, or no link or no new layout was left and no page failed. With `DEEPEN=on` there is no limit on backfills: a host that took no page in 3 backfills in a row (`MAX_IDLE_ROUNDS`) is marked complete with `closedBy: idle`, and the first backfill opens once the hosts the old limit of 3 backfills closed (complete, no `closedBy`, under 30 pages). Without it (the default) a host is closed after 3 backfills, as before, and sites are taken least recently backfilled first.
- A backfill opens the home URL in the ledger only to read its links. It takes no shot and adds no record for it. If that address does not answer, the collector stops rather than trying another address. Only an entry without a home URL starts from the queue. A backfill that is blocked adds no strike unless the site says no (denied), and never hides the pages the host already has.

## What a capture keeps

- A page that scrolls inside a container, not the document, is grown to the container's height. This happens only when the document does not scroll (at most 1.3 viewports) and the container is on screen, so a slide-out menu parked off screen stays closed.
- A page whose final address the site already has at that size is not shot (`shot: duplicate`).
- A shot with a blank Section (at least 97% one colour, at most 0.2% ink) is taken once more after 5 s. If every Section is still blank the file is deleted (`shot: blank`). Partly blank shots are kept; publish leaves their blank Sections out.
- A page whose own stylesheet answered an error status (other than 404 or 410, which only list the file in `cssMissing` while another own stylesheet loaded), failed to connect, answered with something that is not CSS (a security check page), or was blocked by the page's own Content-Security-Policy (`csp`) is not shot (`shot: css-failed`, and `cssFailed` says which file). It is a refusal (`denied`), not retried and not worked around. A stylesheet from another host does not count.
- After the last shot the page is read again. If it now shows the browser's own error page or Next.js's built-in error screen, the file is deleted (`shot: load-error`, and `loadError` names the screen). It is a transient failure, below.
- One page load has 90 s in all, then it is recorded with an error.

## Timing

Measured on this Mac: 16 to 28 s per page and viewport (load, popups, scroll, shot, 3 s delay). A full visit is about 20 captures plus the links load and the pages opened and not kept: 6 to 10 minutes. A new site's visit stops opening the pages beyond the page kinds and empty pages at its share of the run's time and at 3 minutes. With `DEEPEN=on` a backfill visit has no share: it ends at its 10 pages (or the 10 free pages the site has left), 25 minutes (`SITE_BUDGET_MS`, twice the slow case) or the run's end. Without it a backfill is as it was: its sites share the run's time, no page is held back for a run end that no caller gave, and the watchdog is the only end. With deepening on, the cloud run gives `RUN_DEADLINE_AT` (the end of what is left of the day's 36 minutes, counted from when the capture starts, setup and browser launch included); `RUN_BUDGET_MIN` is the same from the program's start. No page starts with under 200 seconds left, no capture, home retry (its wait included) or Thai-address look-up with under 120, and the clock is checked again after sitemap reads and pauses, one clock for new and backfill; each capture's own limit is the time left (at most 90 s) and covers opening and closing its context, and robots.txt reads, the Thai-address search and sitemap reads take what is left; without deepening a capture's 90 s count from its opened context as before; `DEEPEN=on` switches on the free 10 pages and the reopening, otherwise a backfill is 3 rounds a site; `WATCHDOG_MIN` (default 270, the Mac's jobs) only catches a hang, and the cloud run sets `WATCHDOG_AT` 1 minute past the end, counted from before the wait for the lock until the browser has closed, where a run still going is stopped and keeps the sites it finished. The 07:00 backfill on the Mac waits at most 240 minutes from 07:00, so it always gets the lock before the 06:00 run's watchdog could end it (10:30).

## Files

| Path | What |
|------|------|
| `collect.mjs` | One run: guards, lock, mode, site loop, run record |
| `page-capture.mjs` | Captures one page and picks a page per page kind |
| `page-chooser.mjs` | Finds further pages in links and the sitemap, by address shape and section |
| `../data/site-editions.tsv` | Sites captured again from their Thai address (`SPEC.md`, Capture) |
| `select-sites.mjs` | Which sites a `new` or `backfill` run takes |
| `site-address.mjs` | The address a site is captured from: its domain, `www.` when only that answers, or the address of its Thai pages |
| `own-side-fault.mjs` | Whether a site that gave no answer is at fault, or this computer |
| `ledger.mjs` | Ledger entries and the migration of old ones |
| `deploy.sh <commit>` | Pins a commit (collector, seed refresh scripts, `npm ci --omit=dev`) into `~/thai-ui-library-collector/releases/<sha12>/` and renders the plists for the two collector jobs, an acceptance job and the weekly seed refresh |
| `acceptance/run-proofs.sh` | Failure, lock, interruption and disk proofs, each with its own state |

## Status

Each run writes `<state>/runs/<runId>.json` (plus `<runId>.log`), updates `<state>/last-run.json`, and on success `<state>/last-success.json`. Its heartbeat refreshes every 30 s.

| Status | Exit | When |
|--------|------|------|
| `success` | 0 | every selected site captured, or a backfill host had nothing new to take |
| `failure` | 1 | nothing captured: disk under the floor at start, every site failed, a crash, or the watchdog or a signal stopped it before the first site finished |
| `partial` | 2 | some sites captured but others failed, or the run stopped early (disk under the floor mid-run, watchdog, signal) |
| `empty` | 3 | nothing left for this mode to take |
| `lock_contention` | 4 | another collector run holds the lock |

If a run is killed with no chance to clean up, its record stays `running`. The next run that gets the lock marks it `failure` with reason `abandoned`.

Denied (401, 403, 407, 429, 451, a block or challenge page, or robots.txt disallowing the home page): the collector stops that site, takes no retry, and quarantines the host. A `robots.txt` that answers 5xx or gives no answer closes that address too. That counts as a transient failure, not a denial. When starting from the queue, the collector tries `www.` if the domain gives no answer. A new site that fails for any other reason than a denial or a near-empty page, or that opens in another language outside `.th`, is first looked for at its Thai address; without one it gets a strike (`SPEC.md`, Capture). Transient (network error, timeout, 5xx, or a load error screen with any status): it retries at most twice, after 10 s and then 30 s, then records a strike. A host is quarantined on its third strike. A failure of this computer's own DNS or connection is not a strike; `SPEC.md` (Capture) says how the collector tells.

To let a host back in, delete its line from the quarantine list, or name it in `data/released-hosts.txt` with the date on its line. At its start each run takes those lines off and clears the hosts' strikes. A host listed again under a later date stays out.

## Run by hand

```bash
MODE=new CAPTURE_OUT=/tmp/c/out CAPTURE_STATE_DIR=/tmp/c/state LIMIT=1 \
  QUEUE_FILE=~/thai-ui-library-data/seed/queue.jsonl node collector/collect.mjs
```

## Install, check, roll back

```bash
collector/deploy.sh <commit>                      # pin + render plists; loads nothing
for L in com.parin.thai-ui-library.collector com.parin.thai-ui-library.collector-backfill; do
  cp ~/thai-ui-library-collector/launchd/$L.plist ~/Library/LaunchAgents/
  launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/$L.plist
  launchctl print gui/$(id -u)/$L | grep -E 'state|last exit|runs'
done
cat ~/thai-ui-library-data/state/last-run.json
```

The weekly seed refresh installs the same way, with label `com.parin.thai-ui-library.seed-refresh` (Monday 10:00; logs `~/thai-ui-library-collector/logs/seed-refresh.{out,err}.log`). Do not `kickstart` it to test; run `node scripts/refresh-seed-queue.mjs --queue <copy>` on a copy instead.

Moving the collector to a new queue path means re-rendering its plist with `deploy.sh`, then `bootout` and `bootstrap`. Do that only when no run is in progress.

Roll back to an earlier release: run `deploy.sh <older commit>`, then `bootout`, copy, and `bootstrap` again. To remove a job (repeat for the backfill label):

```bash
launchctl bootout gui/$(id -u)/$L
rm ~/Library/LaunchAgents/$L.plist
```

Neither step touches captures, the ledger, strike counts or quarantine.

launchd uses the Mac's time zone, which must be Asia/Bangkok. If the Mac is asleep at 06:00, launchd starts the run when it wakes.
