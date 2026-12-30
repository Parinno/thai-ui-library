# Daily capture runbook

The daily run is on GitHub Actions (`SPEC.md`, ADR 0011). What follows is the Mac fallback; use it only with the workflow disabled, because two writers lose each other's entries.

## Layout

| Path | Role |
|------|------|
| `collector/collect.mjs` | Queue-driven capture, scheduled or by hand (`collector/README.md`) |
| `scripts/analyze-capture.mjs` | Summarize a results.json |
| `scripts/refresh-seed-queue.mjs` | Weekly seed refresh: runs the seed builder and appends new hosts to the live queue |
| `~/thai-ui-library-data/seed/queue.jsonl` | The live queue the collector reads and the weekly refresh grows (`{"url","host","source","sourceAddress"?}` or bare URL); not in git |
| `data/seed/queue.jsonl` | Frozen starting queue (459 hosts). Nothing writes it; `collect.mjs` still defaults to it |
| `data/blocklist.txt` | Domains to skip (takedowns) |
| `data/quarantine.txt` | Hosts to skip that are not takedowns, kept by hand; the scheduled jobs read it, nothing writes it |
| `~/thai-ui-library-data/state/quarantine.txt` | Hosts the collector stopped taking, after a refusal or 3 hard fails; delete a line to let one back in |
| `data/released-hosts.txt` | Hosts to let back in, each with the date on its quarantine line; the next collector run takes that line off and clears the host's strikes |
| `~/thai-ui-library-data/captures/YYYY-MM-DD/` | Screenshots + `results.json` (not in git) |
| `~/thai-ui-library-data/tooling/` | `playwright` install |
| `~/thai-ui-library-data/state/captured-hosts.json` | Ledger: hosts already captured, with the page kinds taken and whether the host is complete (the queue cursor and the backfill list) |
| `~/thai-ui-library-data/state/hard-fails.json` | Hard-fail count per host |
| `~/thai-ui-library-data/state/capture-batch.lock` | Held by the running process (pid) |

## Caps / schedule

On the Mac, launchd runs the jobs below. `collector/deploy.sh` pins a commit and renders their plists (see `collector/README.md`).

- **Daily 06:00 Asia/Bangkok**, `MODE=new`, **15** sites from the queue that are not in the ledger — launchd `com.parin.thai-ui-library.collector`
- **Daily 07:00 Asia/Bangkok**, `MODE=backfill`, **15** ledger hosts that are not complete — launchd `com.parin.thai-ui-library.collector-backfill`; waits for the 06:00 run to finish (up to 4 h)
- A visit adds at most 10 pages to a site, and a site keeps at most 30, desktop and mobile. On GitHub a site already in the library gets at most 10 more pages in all (the free choice), and only when the repository variable `CAPTURE_DEEPEN` is `on`; the Mac run does not deepen: with `DEEPEN` unset (the default, off) a backfill is what it was before, 3 rounds a site and then closed. Only the hosted wrapper sets `DEEPEN=on`, once the owner has agreed; then a site stays open for later backfills until it is full, has no new layout or has taken 10 more pages than it had when deepening began. Which pages, and the ledger format: `collector/README.md`. On GitHub the same capture runs in the Capture workflow, with sites captured side by side and the day's 36 minutes split between new sites and added pages (`SPEC.md`, The run).
- **Weekly Mon 10:00 Asia/Bangkok** seed refresh — launchd `com.parin.thai-ui-library.seed-refresh`; logs in `~/thai-ui-library-collector/logs/seed-refresh.{out,err}.log`

## Weekly seed refresh

Runs `scripts/build-seed.mjs --dry-run` (CrUX Thailand top list plus `data/seed/clusters.jsonl`; nothing goes to Postgres, so the job needs no Docker), then merges the result into the live queue: existing lines keep their order and gain only a `sourceAddress`, new hosts go on the end, blocklisted hosts and hosts already in the queue are not added, and the file is replaced by rename. The collector reads the queue once at the start of a run, so a refresh during a run does not disturb it and takes no lock. Each new line's URL is `https://<domain>/`; a site that answers only at `www.` is captured from there. `sourceAddress` is the address the refresh found the site at, when that is neither the domain nor `www.`; the collector may take the site's Thai pages from it (`SPEC.md`, Capture).

```bash
node scripts/refresh-seed-queue.mjs --queue /tmp/queue-copy.jsonl --crux-dir /tmp/crux   # try it on a copy
```

## Manual / dry-run

```bash
# once
mkdir -p ~/thai-ui-library-data/tooling
cd ~/thai-ui-library-data/tooling && npm init -y && npm i playwright && npx playwright install chromium

# dry-run 2 sites without touching the real ledger
cd ~/thai-ui-library
MODE=new LIMIT=2 CAPTURE_STATE_DIR=/tmp/cap-state CAPTURE_OUT=/tmp/cap-out node collector/collect.mjs
# run it again: the log line shows skipped={"captured":2,...} and it takes the next 2 hosts
```

To take chosen sites, list their URLs one per line in a file and pass it as `QUEUE_FILE`, with a state folder and output folder of its own as above. The real ledger would skip a host it already has.

## What each run does

1. Clamps `LIMIT` to 50 (default 15). `MODE` must be `new` or `backfill`.
2. Exits 1 if free disk on `~/thai-ui-library-data` is under `MIN_FREE_GB` (default 20). Checked again before each site; a run stops early when it drops below.
3. Exits 4 if another live process holds the lock; `backfill` first waits up to 4 h for it. A lock whose pid is dead is removed and taken over.
4. `new`: walks the queue in order and takes the first `LIMIT` hosts that are not in the blocklist, quarantine, ledger, or today's `results.json`. `backfill`: takes the first `LIMIT` incomplete ledger hosts, fewest backfills first, then the most page slots left to try (every site has a round before any has a second). The ledger is keyed by host, so the weekly seed refresh can rewrite or re-order the queue. When every host is done the run exits 3 (`empty`).
5. Reads the site's `robots.txt` before any page. One that cannot be read, or that disallows the home page, closes the site: no page is opened.
6. After each site, writes `results.json`, then adds the host to the ledger or records why it failed. Which failures are a strike and which quarantine the host at once: `collector/README.md`, Status. A failed host is skipped for the rest of the day and, unless quarantined, retried on a later day.

A run killed mid-site loses only that site; the next run the same day skips the sites already in `results.json` and starts there.

## launchd jobs (Mac fallback)

`collector/deploy.sh <commit>` renders the plists into `~/thai-ui-library-collector/launchd/`. Copy them to `~/Library/LaunchAgents/` and load each one with `launchctl bootstrap gui/$(id -u) <plist>`. Logs are in `~/thai-ui-library-collector/logs/`.

| Label | Runs |
|-------|------|
| `com.parin.thai-ui-library.collector` | `MODE=new`, daily 06:00 |
| `com.parin.thai-ui-library.collector-backfill` | `MODE=backfill`, daily 07:00; waits up to 4 h for the 06:00 run |
| `com.parin.thai-ui-library.collector-acceptance` | `MODE=new`, `LIMIT=1` every 4 min, own state; proof runs, not the corpus |
| `com.parin.thai-ui-library.data-service-after-collector` | Every 600 s (`StartInterval`); plist in this repo's `launchd/`. One tick of `scripts/after-collector.mjs` ingests, blurs and publishes each finished collector run, with a lock, status and retry. It never starts a capture |

The after-collector reads the collector's run records in `~/thai-ui-library-data/state/runs/`. Its status is in `~/thai-ui-library-data/data-service/after-collector.json`, and its log in `~/thai-ui-library-data/data-service/after-collector.log`.

```bash
launchctl print gui/$(id -u)/<label> | grep -E 'state|runs|last exit'   # check one job
launchctl kickstart gui/$(id -u)/com.parin.thai-ui-library.data-service-after-collector   # one tick now
node scripts/after-collector.mjs --status          # status file, no lock, no DB
node scripts/after-collector.mjs --retry <runId>   # clear a backoff; the next tick tries it
launchctl bootout gui/$(id -u)/<label>            # stop one job; then move its plist out of ~/Library/LaunchAgents
```

Stopping a job keeps captures, the ledger, strike counts and quarantine in place.

## Stop / skip rules

- Free disk &lt; ~20 GB → script refuses to start
- 3 hard fails for a host → `~/thai-ui-library-data/state/quarantine.txt` (not blocklist). A failure of this computer's own DNS or connection is not a hard fail (`SPEC.md`, Capture)
- Never force-push, publish, delete corpus, or start a paid service without the owner's yes
