# Daily capture runbook

The daily run is on GitHub Actions (`SPEC.md`, ADR 0011). What follows is the Mac fallback; use it only with the workflow disabled, because two writers lose each other's entries.

$0 plan: Playwright screenshots + CSV/JSON metrics only. **No** Anthropic Batch API / Haiku tagging. Flavor/dedupe later via local SigLIP2 + Flavor rules (#5 / ADR 0002).

## Layout

| Path | Role |
|------|------|
| `scripts/capture-batch.mjs` | Queue-driven capture (from capture-20) |
| `scripts/analyze-capture.mjs` | Summarize a results.json |
| `scripts/refresh-seed-queue.mjs` | Weekly seed refresh: runs the seed builder and appends new hosts to the live queue |
| `~/thai-ui-library-data/seed/queue.jsonl` | The live queue the collector reads and the weekly refresh grows (`{"url","host","source"}` or bare URL); not in git |
| `data/seed/queue.jsonl` | Frozen starting queue (520 hosts). Nothing writes it; `run.mjs` and `capture-batch.mjs` still default to it |
| `data/blocklist.txt` | Domains to skip (takedowns) |
| `data/quarantine.txt` | Hosts skipped after 3 hard fails; delete a line to let one back in |
| `~/thai-ui-library-data/captures/YYYY-MM-DD/` | Screenshots + `results.json` (not in git) |
| `~/thai-ui-library-data/tooling/` | `playwright` install |
| `~/thai-ui-library-data/state/captured-hosts.json` | Ledger: hosts already captured, with the page kinds taken and whether the host is complete (the queue cursor and the backfill list) |
| `~/thai-ui-library-data/state/hard-fails.json` | Hard-fail count per host |
| `~/thai-ui-library-data/state/capture-batch.lock` | Held by the running process (pid) |

## Caps / schedule

The Grok Bot routines are retired (Parin decided 2026-11-07). launchd owns both jobs; `collector/deploy.sh` pins a commit and renders their plists (see `collector/README.md`).

- **Daily 06:00 Asia/Bangkok**, `MODE=new`, **15** sites from the queue that are not in the ledger — launchd `com.parin.thai-ui-library.collector`
- **Daily 07:00 Asia/Bangkok**, `MODE=backfill`, **15** ledger hosts that are missing page kinds — launchd `com.parin.thai-ui-library.collector-backfill`; waits for the 06:00 run to finish (up to 4 h)
- Each site is its home page plus up to 11 more pages (one per page kind), desktop and mobile. Kinds and ledger format: `collector/README.md`
- **Weekly Mon 10:00 Asia/Bangkok** seed refresh — launchd `com.parin.thai-ui-library.seed-refresh`; logs in `~/thai-ui-library-collector/logs/seed-refresh.{out,err}.log`

The safety rules below (cap, lock, host ledger, quarantine, disk guard) landed on main in `a328eb6`.

## Weekly seed refresh

Runs `scripts/build-seed.mjs --dry-run` (CrUX Thailand top list plus `data/seed/clusters.jsonl`; nothing goes to Postgres, so the job needs no Docker), then merges the result into the live queue: existing lines keep their order, new hosts go on the end, blocklisted hosts and hosts already in the queue are not added, and the file is replaced by rename. The collector reads the queue once at the start of a run, so a refresh during a run does not disturb it and takes no lock. Each new line's URL is `https://<domain>/`; a site that answers only at `www.` is captured from there (`SPEC.md`, Capture).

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
LIMIT=2 CAPTURE_STATE_DIR=/tmp/cap-state CAPTURE_OUT=/tmp/cap-out QUARANTINE=/tmp/cap-quarantine.txt \
  node scripts/capture-batch.mjs
# run it again: the log line shows skipped={"captured":2,...} and it takes the next 2 hosts
```

`ONLY=finnomena` re-captures matching hosts even if the ledger has them, replacing them in today's `results.json`.

## What each run does

1. Clamps `LIMIT` to 50 (default 15). `MODE` must be `new` or `backfill`.
2. Exits 1 if free disk on `~/thai-ui-library-data` is under `MIN_FREE_GB` (default 20). Checked again before each site; a run stops early when it drops below.
3. Exits 1 if another live process holds the lock. A lock whose pid is dead is removed and taken over.
4. `new`: walks the queue in order and takes the first `LIMIT` hosts that are not in the blocklist, quarantine, ledger, or today's `results.json`. `backfill`: takes the first `LIMIT` incomplete ledger hosts, least recently backfilled first. The ledger is keyed by host, so the weekly seed refresh can rewrite or re-order the queue. When every host is done the run exits 0 with "No sites to capture".
5. After each site, writes `results.json`, then either adds the host to the ledger or, on a hard fail (desktop home still blocked after the stealth retry: network error, HTTP ≥ 400, block page or near-empty body), adds a strike. A failed host is skipped for the rest of the day and retried on a later day; the third strike appends it to `data/quarantine.txt`.

A run killed mid-site loses only that site; the next run the same day skips the sites already in `results.json` and starts there.

## Stop / skip rules

- Claude weekly quota &lt; ~15% → skip Orca-supervised runs
- Free disk &lt; ~20 GB → script refuses to start
- 3 hard fails for a host → `data/quarantine.txt` (not blocklist). In the collector, a failure of this computer's own DNS or connection is not a hard fail (`SPEC.md`, Capture)
- Never force-push, publish, delete corpus, or enable Batch API without Parin

## Orchestration

Orca Bro owns live sessions; compact only when context **&gt; 200k**. No Parin pings for routine capture noise.
