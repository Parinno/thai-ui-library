# Daily capture runbook

$0 plan: Playwright screenshots + CSV/JSON metrics only. **No** Anthropic Batch API / Haiku tagging. Flavor/dedupe later via local SigLIP2 + Flavor rules (#5 / ADR 0002).

## Layout

| Path | Role |
|------|------|
| `scripts/capture-batch.mjs` | Queue-driven capture (from capture-20) |
| `scripts/analyze-capture.mjs` | Summarize a results.json |
| `data/seed/queue.jsonl` | Next sites (`{"url","host","source"}` or bare URL) |
| `data/blocklist.txt` | Domains to skip (takedowns) |
| `data/quarantine.txt` | Hosts skipped after 3 hard fails; delete a line to let one back in |
| `~/thai-ui-library-data/captures/YYYY-MM-DD/` | Screenshots + `results.json` (not in git) |
| `~/thai-ui-library-data/tooling/` | `playwright` install |
| `~/thai-ui-library-data/state/captured-hosts.json` | Ledger: hosts already captured, any day (the queue cursor) |
| `~/thai-ui-library-data/state/hard-fails.json` | Hard-fail count per host |
| `~/thai-ui-library-data/state/capture-batch.lock` | Held by the running process (pid) |

## Caps / schedule (routines enabled)

- **Daily 09:30 Asia/Bangkok**, cap **50** sites — Grok Bot routine `thai-ui-library daily capture` (**enabled**)
- **Weekly Mon 10:00** seed refresh — `thai-ui-library weekly seed refresh` (**enabled**)

The safety rules below (cap, lock, host ledger, quarantine, disk guard) landed on main in `a328eb6`.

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

1. Clamps `LIMIT` to 50.
2. Exits 1 if free disk on `~/thai-ui-library-data` is under `MIN_FREE_GB` (default 20). Checked again before each site; a run stops early when it drops below.
3. Exits 1 if another live process holds the lock. A lock whose pid is dead is removed and taken over.
4. Walks the queue in order and takes the first `LIMIT` hosts that are not in the blocklist, quarantine, ledger, or today's `results.json`. The ledger is keyed by host, so the weekly seed refresh can rewrite or re-order the queue. When every host is done the run exits 0 with "No sites to capture".
5. After each site, writes `results.json`, then either adds the host to the ledger or, on a hard fail (desktop home still blocked after the stealth retry: network error, HTTP ≥ 400, block page or near-empty body), adds a strike. A failed host is skipped for the rest of the day and retried on a later day; the third strike appends it to `data/quarantine.txt`.

A run killed mid-site loses only that site; the next run the same day skips the sites already in `results.json` and starts there.

## Stop / skip rules

- Claude weekly quota &lt; ~15% → skip Orca-supervised runs
- Free disk &lt; ~20 GB → script refuses to start
- 3 hard fails for a host → `data/quarantine.txt` (not blocklist)
- Never force-push, publish, delete corpus, or enable Batch API without Parin

## Orchestration

Orca Bro owns live sessions; compact only when context **&gt; 200k**. No Parin pings for routine capture noise.
