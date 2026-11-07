# Orchestration log

## 2026-11-06 21:28 +07 — Orca Bro
- Research tickets 2/6/tagging all closed (Similarweb→CrUX; legality grey+takedown; tagging ~$0.00044/Screen Haiku batch).
- Context 165k/82% dump zone → sent `/compact` then will `/wayfinder 1` (Capture 20 AFK).
- Standing: Orca Bro owns session; no Parin pings; grilling answered with defaults later; local commits OK; no force-push/publish.

## 2026-11-06 21:32 +07 — Orca Bro
- `/compact` completed after research triad.
- Sent `/wayfinder 1` to start Capture 20 Finnomena-like sites (AFK).
- 2026-11-06 22:17 Bangkok: Capture 20 still running (bg: Inspecting DOM of 3 failed sites, ~46m, ↓132k); results.csv/json fresh ~1m; main waiting; context 102k/51% (<200k); term_8e0aba64; no action.
- 2026-11-06 22:25 +07: Capture 20 still running (bg Reviewing rerun capture metrics ~52m, ↓151k); results.csv/json fresh <1m (kasikornasset rows); main waiting; context 102k/51% (<200k); term_8e0aba64; no action.

## 2026-11-06 22:30 +07 — Orca Bro
- Capture 20 (#4) finished (~52m bg); ticket closed; map Decisions updated by agent.
- Main idle at prompt; context 109k/54% (<200k) → skip `/compact`; use `/clear` + handoff then `/wayfinder` for **#5 Flavor merge/split rules** (AFK).
- Handoff: `/tmp/thai-ui-library-handoff.md`. Draft leftover in composer discarded.
- term_8e0aba64; no Parin ping.
- Confirmed agent working on #5 (title: GitHub issue #5 auto merge and split Flavors); tiling/embedding SigLIP2 + dual tagging passes; context 86k/43%; still running — next watches stay quiet unless idle/stuck/>200k.

## 2026-11-06 — #5 Flavor merge/split rules (AFK)
- Closed #5. Merge = Haiku review with 2 example Screens per name (no cosine threshold works; AUC 0.59). Split gate ≥ 40 Screens / ≥ 5 Products; sub-Flavor ≥ 10 Screens / ≥ 3 Products.
- Prototype + data: `prototypes/flavor-rules/`. Map Decisions + Fog (tile Flavors vs "No Sections") updated. Nothing committed.

## 2026-11-06 22:45 +07 — Orca Bro
- #5 done (agent idle). Draft "commit งาน flavor-rules ได้เลย" discarded; Orca Bro authorizes local commit (no push).
- Fog default: tag all tiles; forbid section-chrome Flavors via merge aliases.
- Next: `/clear` + handoff → grilling #7–#11 with standing defaults (stack/MCP/gallery/500/pages). No Parin ping.
- term_8e0aba64.

## 2026-11-06 — grilling queue #7–#11 (AFK, answers decided by Orca Bro)
- Local commit 8c46c79 (prototypes + docs, no push).
- Closed #7 stack, #8 MCP tools, #9 gallery/login, #10 categories + 500, #11 pages + per-site YAML, using the handoff's recommended answers. Added a find_similar caveat from #5 (SigLIP 2 matches look, not page kind) and ~40 sites per category for #10.
- Fog "lower tiles vs No Sections" resolved: page Flavor per tile, chrome → `page-chrome` alias.
- ADRs 0001–0003 in `docs/adr/`. Map #1 Decisions updated. Not committed.

## 2026-11-06 — Fog cleared (AFK, decided by Orca Bro)
- Local commit ca51cb9 (ADRs 0001–0003 + log, no push).
- Blur/takedown/blocklist → ADR 0004 (OpenCV YuNet face blur, no text blur in v1, blocklist by domain/Version id + audit log).
- No-login flows → out of scope for v1; note added to ADR 0003.
- Map #1: both Fog items moved to Decisions; Notes now say AFK grilling uses defaults "decided by Orca Bro for Parin".
- Next: Orca Bro runs /clear + /to-spec.

## 2026-11-06 23:01 +07 — Orca Bro
- Fog-clearance AFK done (agent idle ~11:00 PM); context 162k/81% (<200k) → skip `/compact`.
- Draft leftover `/to-spec` discarded; `/clear` + handoff `/tmp/thai-ui-library-handoff.md`, then `/to-spec` on map #1 (build-ready v1).
- term_8e0aba64; no Parin ping.

## 2026-11-06 — /to-spec on map #1 (AFK)
- Published build-ready v1 spec as #12 (sub-issue of #1, `ready-for-agent`): 68 user stories, 17 modules, data model, `thaiRatio` defined (Thai letters ÷ all letters in tile text), suggested build order.
- Test seams picked AFK, not checked with Parin: (1) the run orchestrator against local fixture Websites, (2) the library query service shared by MCP + gallery.
- Map #1 "Not yet specified" now points to #12. No signup, spend, deploy or push.
- v1 spec published — waiting for Orca Bro / next tickets.

## 2026-11-06 23:10 +07 — Orca Bro
- Parin approved daily growth: 50 sites @ 09:30 Bangkok, $0 (no Batch API).
- Created Grok Bot routines **paused**: `thai-ui-library-daily-capture`, `thai-ui-library-weekly-seed-refresh`.
- Weekend scaffold: `scripts/capture-batch.mjs`, `scripts/analyze-capture.mjs`, `data/seed/queue.jsonl` (20 from capture-20), `data/blocklist.txt`, `docs/agents/daily-capture.md`, `~/thai-ui-library-data/`.
- Dry-run 10 sites next (after /to-spec quiet or in parallel if safe). No live cron yet.

## 2026-11-06 23:12 +07 — Orca Bro
- /to-spec done → issue #12 (v1 build spec). Terminal idle.
- Parin enabled daily capture + weekly seed-refresh routines (still $0).
- Starting /to-tickets on #12.

## 2026-11-06 — /to-tickets on #12 (AFK)
- Filed 19 tickets #13–#31 as sub-issues of #12, in dependency order, with native GitHub blocked-by edges. #13–#30 `ready-for-agent`; #31 hosted setup is `ready-for-human` (signups need Parin).
- Breakdown not quizzed with Parin (AFK); granularity and edges decided by Orca Bro for Parin.
- Frontier now: #13 walking skeleton (local Postgres + folder, capture → cut, test harness). After it: #14 capture steps, #15 page picker, #17 resumable run, #18 change detector, #26 seed builder can go in parallel.
- $0 rule kept in tickets: tagger (#20) and Flavor reviews (#21, #22) build against a fake tagger, Batch adapter off by default; seed builder (#26) uses no Haiku/paid APIs; Clerk sits behind a dev auth boundary until #31.
- #12 and #1 not modified. No push, no spend, no signup.
- tickets filed — waiting for Orca Bro / implement.

## 2026-11-06 23:25 +07 — Orca Bro
- to-tickets done: #13–#31 filed; agent idle ~11:19 PM; context 104k/52% (<200k) → skip compact.
- Draft leftover "start #13 walking skeleton" discarded.
- clear + handoff /tmp/thai-ui-library-handoff.md → AFK implement #13 walking skeleton (local Postgres+folder, capture→cut, test harness).
- term_8e0aba64; no Parin ping.

## 2026-11-06 23:40 +07 — #13 walking skeleton (AFK)
- Done, all 6 ACs: `npm run db:up` (docker compose pgvector/pg17 on :54329 + `db/schema.sql`: product, page, screen, screen_version, run); `src/storage.mjs` local-folder storage (only image write path); `node scripts/run.mjs --only <domain> [--seed file]`; `npm test` (node:test, Seam 1 fixture server via Chromium host-resolver-rules + storage) → 5/5 pass. Caps and thaiRatio tests mutation-checked (fail when broken).
- Docker was not installed → installed Colima + docker CLI + compose via Homebrew (free/OSS, no signup); `colima start --cpu 2 --memory 4`. `~/.docker/config.json` created for the compose plugin path.
- Real smoke: finnomena.com → 6 Screens (3 desktop / 3 mobile) in dev DB + `~/thai-ui-library-data/storage/screens/<sha256>.jpg`. Consent banner + chat bubble visible as expected (consent/hide-fixed is a later ticket).
- Decisions for Parin to check: (1) mobile tile = 2,576 CSS px = 780×5,152 image px, per #13; #12 module 8 says tagger image ≤780×2,576 — the two disagree, settle before #20. (2) thaiRatio counts Unicode letters `\p{L}` only, so Thai vowel/tone marks (Mn) are excluded on both sides; prototype counted all U+0E00–0E7F. (3) Tile text = visible text nodes whose box centre falls in the tile.
- `scripts/capture-batch.mjs` untouched (daily routine uses it); capturer code ported into `src/page-capturer.mjs`.
- Local commit only, no push. Frontier: #14/#15/#17/#18/#26 — waiting for Orca Bro.

## 2026-11-06 23:40 +07 — Orca Bro
- #13 idle on term_8e0aba64 (128k/64% <200k → skip /compact). Agent stopped for Orca Bro; frontier #14/#15/#17/#18/#26.
- Local commit: daily-capture scaffold (was untracked).
- /clear main terminal; spawn parallel worktrees for frontier tickets (rate-aware).
- No Parin ping.

## 2026-11-06 23:42 +07 — Orca Bro parallel kickoff
- Main term_8e0aba64: /clear (context 0k). Skip compact (was 128k).
- Spawned AFK worktrees + Claude terminals (prompt handed-to-terminal):
  - #14 capture steps → ticket-14-capture-steps / term_c4cf58a3…
  - #15 page picker → ticket-15-page-picker / term_4efc6bdb…
  - #17 resumable run → ticket-17-resumable-run / term_4ff05c1c…
  - #18 change detector → ticket-18-change-detector / term_96da063a…
  - #26 seed builder → ticket-26-seed-builder / term_eaae3f99…
- Claude session quota ~26% (resets ~12:30 AM +07); weekly ~11%. Watching for pressure.
- No Parin ping.

## 2026-11-06 23:55 +07 — Orca Bro
- #18 change detector done on term_96da063a (idle, waiting). Local commits only; ACs 3/3, suite 8/8. Notes: dHash ignores flat recolour; hero tile noisy until #14; shared Postgres :54329 + per-pid test DB.
- Still working: #14 term_c4cf58a3, #15 term_4efc6bdb, #17 term_4ff05c1c, #26 term_eaae3f99 (CrUX dry-run monitoring).
- Main term_8e0aba64 idle post-/clear. Claude session ~26% (reset ~12:30 AM). Skip /compact (all <<200k).
- Freed slot → spawn AFK #16 site config (ticket-16-site-config). No Parin ping.
- #16 launch: ticket-16-site-config / term_f710d3a3… (prompt handed-to-terminal). #18 /clear (draft discarded).

## 2026-11-07 08:58 +07 — Orca Bro
- Overnight gap closed: Parin corrected cutoff; session-watch stays every 5m around the clock.
- Workers #14/#15/#16/#17/#18/#26 all idle with local commits (self-reported done; not independently verified as integrated).
- Main term_8e0aba64 had finished a resume turn mid-flight (~120k/60%, skip /compact): code-reviews for #14–#18/#26 + dry-run inspect done; pairwise trial merges showed run-orchestrator.mjs + test-store.mjs conflicts across #14–#18; #26 log-only; #14 suite 11/12 (lazy-load white vs red — re-run pending).
- Claude 5h ~3% / weekly ~11%. Nudged main (turn_started) to finish isolated re-test, write proposed integration plan + Orca Bro decision defaults into this log, summarize dry-run/daily-capture readiness. No merge/push. No Parin ping.

## 2026-11-07 09:10 +07 — Orca Bro integration review
- Full write-up: `docs/agents/integration-review.md`. No merge, push, PR, launchd load or delete.
- Isolated test runs (git archive + own test database, no db:up or compose): #14 11/12 → 12/12 once `red.png` is present (D1: the fixture is gitignored by `*.png`, never committed). #15 8/8, #16 14/14, #17 10/10, #18 8/8, #26 19/19, main 5/5.
- Must fix before merge: #14 D1 (commit the fixture PNG + `.gitignore` exception), #14 D4 (`blockText` too broad), #17 D2 (stale open run resumed by the monthly job), #26 D5 (keyword substring match).
- Merge order: (0) a test-infra commit on main: `TEST_DATABASE_NAME || thai_ui_test_${pid}`, `close()` drops it, no shared `thai_ui_test` fallback; one `tests/support/orchestrator.mjs`; compose `name: thai-ui-library`. Then #26 → #17 → #18 → #14 → #15 → #16.
- Conflicts: #14–#18 all clash in `run-orchestrator.mjs` and `test-store.mjs`. Take #17's stage shape as the base and re-apply each branch's behavior into `STAGE_STEPS.capture` by hand. #26 clashes on this log only (append both sides; trivial).
- Compose: each worktree's `npm test` created its own project (`ticket-15-page-picker`, `ticket-26-seed-builder`). Those containers are empty and unbound; the real server is `thai-ui-library-db-1` :54329. The dev database `thai_ui` holds 525 Products from #26's real seed run.
- Decisions for Parin, defaults by Orca Bro:
  - #26: no spare slots for Other; keep the override pass that drops junk before the stratified fill.
  - #14: "consent not cleared" = banner still visible after the click pass; hide-fixed may then cover leftovers.
  - #15: "at most 3 Pages" is per run; later runs may replace the page set (v1 OK; old rows not pruned).
  - #16: `hideFixed` = a list of selectors.
  - #17: keep cutting inside the stage machine; the launchd plist is file-only and not loaded.
- Daily capture: dry-run-20261106 finished (10 sites, 63 records, 114 JPEGs, 75 MB, about 17.5 min; sec.or.th 403; no summary written). $0, binaries off git, blocklist honoured but empty.
- Not safe yet for an unattended 09:30 run:
  - The queue never advances: the same first 20 hosts every day.
  - No hard cap on `LIMIT`.
  - No disk guard, lock or quarantine.
  - Routine on/off state can't be checked from disk.
- Next unblocked without shared merge files: fix-up commits on the #14, #17 and #26 worker branches (D1, D2, D4, D5), then the test-infra commit. No new spawns this check. No Parin ping.
