# Daily capture runbook

$0 plan: Playwright screenshots + CSV/JSON metrics only. **No** Anthropic Batch API / Haiku tagging. Flavor/dedupe later via local SigLIP2 + Flavor rules (#5 / ADR 0002).

## Layout

| Path | Role |
|------|------|
| `scripts/capture-batch.mjs` | Queue-driven capture (from capture-20) |
| `scripts/analyze-capture.mjs` | Summarize a results.json |
| `data/seed/queue.jsonl` | Next sites (`{"url","host","source"}` or bare URL) |
| `data/blocklist.txt` | Domains to skip |
| `~/thai-ui-library-data/captures/YYYY-MM-DD/` | Screenshots + `results.json` (not in git) |
| `~/thai-ui-library-data/tooling/` | `playwright` install |

## Caps / schedule (approved, routines paused)

- **Daily 09:30 Asia/Bangkok**, cap **50** sites — Grok Bot routine `thai-ui-library daily capture` (**paused** until Parin enables after `/to-spec` review)
- **Weekly Mon 10:00** seed refresh — `thai-ui-library weekly seed refresh` (**paused**)

## Manual / dry-run

```bash
# once
mkdir -p ~/thai-ui-library-data/tooling
cd ~/thai-ui-library-data/tooling && npm init -y && npm i playwright && npx playwright install chromium

# dry-run 10 sites
cd ~/thai-ui-library
LIMIT=10 node scripts/capture-batch.mjs
```

## Stop / skip rules

- Claude weekly quota &lt; ~15% → skip Orca-supervised runs
- Free disk &lt; ~20 GB → skip
- 3 hard fails for a host → quarantine (not blocklist) — TBD file `data/quarantine.txt`
- Never force-push, publish, delete corpus, or enable Batch API without Parin

## Orchestration

Orca Bro owns live sessions; compact only when context **&gt; 200k**. No Parin pings for routine capture noise.
