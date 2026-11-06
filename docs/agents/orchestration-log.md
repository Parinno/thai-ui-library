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

## 2026-11-07 — #16 site config (AFK)
- Done, all 3 ACs, TDD at Seam 1 (orchestrator CLI vs fixture Websites): `tests/site-config.test.mjs` 9/9; full suite 14/14. Every override test watched red first; never-overwrite and bad-selector checks also mutation-checked.
- `src/site-config.mjs` loads `capture/sites/<domain>.yaml` (`SITE_CONFIG_DIR` overrides), writes a commented stub with `wx` (never overwrites), validates keys and value types. Unknown key → that Website fails with `<file>: unknown key "<key>"`, run continues.
- Built on main while blockers #14/#15 are still uncommitted in their worktrees. Merge points: #14 consent/hide-fixed/scroll passes should call the config hooks in `page-capturer.mjs`; #15 picker plugs into `pagesToCapture()` in `run-orchestrator.mjs` and is bypassed when `extraUrls` is set. Expect conflicts in page-capturer, run-orchestrator, run.test, seed.jsonl, test-store, package.json.
- Orca Bro defaults (check with Parin): (1) `hideFixed` = list of CSS selectors to hide, on top of #14's automatic rule, not a boolean. (2) `extraUrls` max 2 (home + 2 = ADR's 3-page cap); more is a config error. (3) Home kept when `extraUrls` set; `startUrl` page stored picked-by `config`. (4) Invalid selector / missing `scrollContainer` fails that page-width loudly, not silently. (5) Skipped Websites: no Product/Page rows, listed in `report.skipped`.
- `tests/support/test-store.mjs`: `TEST_DB_NAME` env so parallel worktrees sharing one Postgres don't drop each other's test DB (default unchanged).
- Added dep `yaml`. Local commits only, no push.
