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

## 2026-11-06 — #17 resumable run (AFK)
- Done, all 4 ACs, TDD (`tests/resumable-run.test.mjs`, `tests/launchd.test.mjs`) → `node --test` 10/10 pass. Every new gate mutation-checked: each fails when its piece is removed (skip settled, clean half-done Page, resume, --stage leaves run open, --stage honoured, --only honoured, unknown stage refused).
- Stages `seed` → `capture` in `src/run-orchestrator.mjs` (`runPipeline`, `STAGES`), stage-major loop. `run.progress` = domain → stage → `done`|`failed`; failed counts as settled (not retried in the same run).
- Resume rule: latest unfinished run with the same `options` (`{only}`, sorted, or null = whole seed). `--stage` never closes a run; a full run closes it. A Product killed mid-capture has its partial Versions from that run deleted, then it is recaptured. Report saved after each Product, so it carries across a resume.
- `--only` now optional (no flag = every seed Product).
- launchd: `launchd/com.thai-ui-library.monthly-run.plist` (02:00 on the 1st) → `scripts/monthly-run.sh` (colima start if needed, `db:up`, full run). Not loaded; test asserts `launchctl print` finds nothing. Load command in `docs/agents/monthly-run.md`.
- Test DB is now `thai_ui_test_<pid>`, dropped after the file. The fixed `thai_ui_test` clashed across parallel worktrees. Leftover DBs from other worktrees left alone.
- Decisions for Parin to check: (1) cut stays inside `capture` until raw page captures are stored between stages; (2) a crash waits for the next launchd start (monthly) unless resumed by hand; (3) plist hardcodes `/Users/parin/thai-ui-library` and the zsh login shell for PATH.
- Merge note: #14/#18 also edit `src/run-orchestrator.mjs`; their code goes in as stage steps in `STAGE_STEPS`.
- Local commits only, no push. Waiting for Orca Bro.

## 2026-11-06 — #18 change detector (AFK)
- Done, all 3 ACs: `src/change-detector.mjs` (difference hash on a 32×64 grid = 2,048 bits, stored in `screen_version.perceptual_hash`; `CHANGE_THRESHOLD = 12` bits is the one tuning value). Orchestrator: tile within threshold of the Screen's latest Version → that Version's `last_seen_at` moves, no image written; otherwise new Version. Report gains `newVersions` / `unchanged`.
- Tests: `tests/change-detector.test.mjs` runs a copied `changing.fixture.test` twice (unchanged / heading rewritten → only tile 1 per viewport gets a Version / date banner only → none). `npm test`-equivalent 8/8 pass. Mutation-checked: threshold 0 fails the banner test, 1000 fails the edit test.
- Measured on fixtures: date banner 2–6 bits, rewritten heading ≥30 desktop / ~113 mobile. A 16×32 grid was too coarse (heading = 5 bits desktop), so 32×64.
- For Parin to check: (1) dHash follows edges, not colour — a flat block recoloured alone moves ~3 bits and would not make a Version. (2) Real finnomena.com back-to-back: tiles 1–2 = 0 bits, hero tile = 116 desktop / 17 mobile (carousel/consent/chat bubble), so hero tiles will make a Version every run until #14 consent/hide-fixed lands; tune the threshold after that.
- Test harness: worktrees share the main checkout's Postgres on :54329 (`npm run db:up` in a worktree fails with "port is already allocated" — compose project name is the folder). Test DB is now `thai_ui_test_<pid>`, dropped on close, so parallel worktrees stop dropping each other's DB. Ran tests with `node db/apply-schema.mjs && node --test …` instead of `npm test`.
- Local commits only, no push. Waiting for Orca Bro.

## 2026-11-06 — #14 capture steps (AFK)
- Done, all 6 ACs, on top of the #13 skeleton (`src/page-capturer.mjs`, `src/run-orchestrator.mjs`). `scripts/capture-batch.mjs` untouched.
- Capture order: load → consent pass (CMP selectors → accept-text buttons → close-text buttons → close icons → Escape) → hide floating fixed (never the header or one holding >50% of page text) → scroll-through → consent pass again → screenshot capped 30,000/15,000 CSS px.
- Outcome per page-width: `ok` / `degraded` (consent not cleared, `height capped at N px`, `N image(s) missing`) / `blocked` (HTTP 403/429, captcha text) / `error`. Blocked and error get one retry after the delay. Run report (`run.report` + CLI stdout) has `outcomes` counts and `problems` [{domain, url, viewport, outcome, reasons}]; it replaces #13's `failures`.
- Tests: `tests/capture-steps.test.mjs`, 7 new tests with 12 fixture sites; the suite is 12/12. Each new gate was mutation-checked and failed when its step was removed: consent clicks, hide-fixed, the 50% rule, scroll-through, the retry, the height-cap reason, and sequential viewports for politeness.
- Real smoke: finnomena.com → `ok` on both widths, 6 Screens; consent banner and chat bubble gone (checked by eye).
- Decisions for Parin to check: (1) "consent not cleared" = a consent banner was still showing after a click pass. Hide-fixed then hides it, so the image is clean but the page-width is `degraded`. (2) Close icons now also apply to consent banners (Capture 20 skipped them). (3) Politeness is per-run sequential: one page at a time overall, which covers per-host.
- Infra found: worktrees share one Postgres container, so parallel `npm test` runs dropped each other's `thai_ui_test`. Fixed: the test DB name now carries a hash of the checkout path. Still open: `npm run db:up` fails in a worktree because compose names the project after the folder and port 54329 is taken. I ran `node --test` directly against the running `thai-ui-library-db-1`. Fix (not done): set `name: thai-ui-library` in the compose file.
- Local commits only, no push. Waiting for Orca Bro.

## 2026-11-06 — #15 page picker (AFK, worktree ticket-15-page-picker)
- Done, all 4 ACs, local commits only (no push). `src/page-picker.mjs` + orchestrator now captures home + up to 2 picked Pages, all `picked_by = auto`. `npm test` 8/8 (3 new Seam 1 tests: pick fixture, second run keeps 3 Pages, classed-div nav).
- Gates mutation-checked (each broken in turn → the pick test fails with the wrong pick): off-domain, login wall, nav/footer-only, Thai keywords, English keywords, max 2 extra, classed-block depth.
- Rules: links from nav/header/footer landmarks (incl. open shadow roots) + blocks classed/id'd nav/menu/header/footer ≤3 levels below `<body>`; same registrable domain via `tldts` (new dep, free); score pricing/fees/ราคา/ค่าธรรมเนียม 4 > products/funds/ผลิตภัณฑ์/กองทุน/สินค้า 3 > about/เกี่ยวกับเรา 2 > signup/register/สมัคร 1, tie → document order; keyword-less links never picked; best 6 candidates opened, one landing on a login-like URL (login/signin/sso/auth path or login./auth./accounts. host), another domain or HTTP ≥400 is skipped. Stored URL = where the candidate landed.
- Real smoke (pick only, nothing stored): finnomena → /fund/ + port.finnomena.com/tax-saving-fund; ktc → interest-rates-and-fees + product disclosures; lazada → helpcenter FAQ + /popular-product/; kasikornbank → "Access Denied" to headless (a #14 `blocked` case); scb → festive "Enter Site" splash, no links (site config `startUrl`, #16).
- Test infra: `TEST_DATABASE_NAME` env overrides `thai_ui_test`, because parallel worktrees share one Postgres and each run drops the DB. I ran with `thai_ui_test_t15`. Other worktrees should set their own.
- Decisions for Parin to check: (1) "≤3 Pages per Website" holds per run; if a later run picks different pages, old Page rows stay (with their Screen history), so a Product can pass 3 Page rows over time. Settle with #17/#18. (2) Subdomains count as same site (port./helpcenter.), per "registrable domain". (3) Picking costs one extra home load + up to 6 candidate loads per site, `delayMs` apart.
- #15 done — waiting for Orca Bro.

## 2026-11-07 — #16 site config (AFK)
- Done, all 3 ACs, TDD at Seam 1 (orchestrator CLI vs fixture Websites): `tests/site-config.test.mjs` 9/9; full suite 14/14. Every override test watched red first; never-overwrite and bad-selector checks also mutation-checked.
- `src/site-config.mjs` loads `capture/sites/<domain>.yaml` (`SITE_CONFIG_DIR` overrides), writes a commented stub with `wx` (never overwrites), validates keys and value types. Unknown key → that Website fails with `<file>: unknown key "<key>"`, run continues.
- Built on main while blockers #14/#15 are still uncommitted in their worktrees. Merge points: #14 consent/hide-fixed/scroll passes should call the config hooks in `page-capturer.mjs`; #15 picker plugs into `pagesToCapture()` in `run-orchestrator.mjs` and is bypassed when `extraUrls` is set. Expect conflicts in page-capturer, run-orchestrator, run.test, seed.jsonl, test-store, package.json.
- Orca Bro defaults (check with Parin): (1) `hideFixed` = list of CSS selectors to hide, on top of #14's automatic rule, not a boolean. (2) `extraUrls` max 2 (home + 2 = ADR's 3-page cap); more is a config error. (3) Home kept when `extraUrls` set; `startUrl` page stored picked-by `config`. (4) Invalid selector / missing `scrollContainer` fails that page-width loudly, not silently. (5) Skipped Websites: no Product/Page rows, listed in `report.skipped`.
- `tests/support/test-store.mjs`: `TEST_DB_NAME` env so parallel worktrees sharing one Postgres don't drop each other's test DB (default unchanged).
- Added dep `yaml`. Local commits only, no push.

## 2026-11-07 — #26 seed list builder (AFK)
- Done, all 6 ACs, TDD (`/implement` isn't installed, so I used plain red-green). `npm test` 19/19. Each AC gate was mutation-checked: I broke the blocklist, seed source, `.th` rule, Thai filter, quota, biggest-first spare, rank order, and the re-run upsert one at a time, and the matching test failed every time.
- Source: monthly CrUX Thailand top list from github.com/zakird/crux-top-lists (public CrUX BigQuery export, CC BY 4.0). Plain download, no signup, no BigQuery. `npm run seed` fetches the latest month into `data/seed/crux/` (gitignored). `--crux <file>`, `--dry-run`, `--out <jsonl>`, `--scan-limit` (default 6000).
- Code: `src/seed-list-builder.mjs` (selection), `src/category-rules.mjs` (12 categories + `excluded`), `src/origin-probe.mjs` (one GET per origin: lang/title/meta/og:site_name), `src/domain-name.mjs` (registrable domain, so e-service.rd.go.th → rd.go.th), `store.saveSeedProduct` (upsert by domain, unions kinds), `scripts/build-seed.mjs`.
- Data: `data/seed/clusters.jsonl` holds the 20 capture-20 hosts as cluster `finnomena-like` (sec.or.th → Government/State, the rest Fintech/Investment). `data/seed/category-overrides.txt` is the hand-edited file: `<domain> <Category|excluded>`. `data/blocklist.txt` is honoured: blocked domains are never probed or saved.
- Real run (scan 4,000 origins, ~10 min, $0): 520 Products written to the dev DB (500 crux + 20 seed). A second run left 525 rows, all distinct domains (no duplicates). The extra 5 are origins that answered differently between runs. The builder never deletes Products.
- Decisions for Parin to check:
  1. Spare slots are shared one at a time between categories that still have origins, biggest first, each giving its next best-ranked origin. Plain rank order would hand all the spare to one category.
  2. **Should `Other` get spare slots?** It's the biggest bucket in real data (158 of 500): manga/anime piracy, gambling (`*888`, punycode lucky-number domains), global sites. Recommend: no spare for `Other`, and a junk review via the override file before the first big capture. Not changed, because it's your call.
  3. Probe Thai test: `.th`, or `<html lang="th…">`, or ≥30% Thai letters in title+description. Origins that don't answer are dropped, `.th` included (they can't be captured).
  4. Global sites (YouTube, Google, Facebook…) geolocate by IP and serve `lang="th"` to this Mac whatever the headers say. I listed them as `excluded` in the override file. The probe no longer sends `Accept-Language: th`.
  5. I added an `excluded` rule for gambling/adult/piracy (keywords, `.vip/.bet/.pub/.win/.cool/.casino`, names ending in 3+ digits). Not an AC, but without it the list fills with them. It's still leaky; see 2.
  6. Seed entries win over CrUX (source `seed`, CrUX rank kept) and don't use quota slots ("on top").
  7. Thin categories in the top 4,000: Banking 7, Food 7, Utilities 7, Telecom 10, Health 10. Fill them via clusters/overrides or a larger `--scan-limit`.
- Dev DB now holds those 525 Products, including a few later marked `excluded` (youtube.com etc.). I left them in place because re-runs don't delete.
- 3 local commits (9b2f40b, f43a8ce, 4a78126), no push, no signup, no spend. Waiting for Orca Bro.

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

## 2026-11-07 09:09 +07 — Orca Bro
- Integration review idle on term_8e0aba64 (~140k/70%, skip /compact; Claude 5h ~4% / weekly ~11–12%). Agent waiting after writing `docs/agents/integration-review.md` + log (local `0a0dfda`).
- /clear → 0k, then AFK handoff /tmp/thai-ui-library-handoff.md: fix D1/D4 on #14, D2 on #17, D5 on #26 (worker branches), then test-infra local commit on main. No merge/push/launchd/delete.
- Workers #15/#16/#18 remain idle (local done; not integrated). turn_started on main for defect fixes.
- No Parin ping.

## 2026-11-07 ~09:12 Asia/Bangkok — watch check
- main term_8e0aba64 working (◑ review fixes); context ~85k/42%; skip /compact
- subagents live: seed.jsonl append + resumeOrStartRun fix (integration D1/D2/D5 path)
- workers #14–#18/#26 idle local-done unverified; left alone
- stayed quiet; no send/merge/push; no Parin ping

## 2026-11-07 ~09:25 +07 — defect fixes done (local commits only)
- #14 `3587bf3` red.png tracked (`!tests/fixtures/**`) = D1; `2899dba` blockText matches title, body only if <300 chars; 403/429 unchanged = D4. Clean export 13/13.
- #17 `c941318` resume only open runs started in current Bangkok month; older open runs left untouched = D2. Clean export 11/11. D3 lock still open.
- #26 `273504b` English keywords whole-word / whole hostname label; Thai stays substring = D5. `b9731b9` hostname-only gambling/adult fragments (ufabet, slotxo, pgslot…; not ufa/bet/slot — manufacture/alphabet/timeslot). Clean export 20/20. D6 not done.
- main `008972a` test DB `TEST_DATABASE_NAME || thai_ui_test_${pid}`, close() drops own only; shared `tests/support/orchestrator.mjs`; compose `name: thai-ui-library`; fixture gitignore exception. 5/5; `thai_ui_test` oid unchanged across 3 runs.
- Branches still carry own test-store.mjs (#14 path hash, #26 hardcoded `thai_ui_test`) — drop at merge per review.
- No merge/push/launchd/delete. Idle for Orca Bro.

## 2026-11-07 ~09:22 Asia/Bangkok — Orca Bro watch
- main term_8e0aba64 working/monitoring D3+D6 verify (context ~93k/46%, skip /compact); last assistant claimed D1/D4/D2/D5 + test-infra local commits done, idle-for-Bro, then started verify shell (~backend-builder resumable-run tests).
- Workers #14–#18/#26 idle local-done unverified — left alone.
- Claude ~5% session / ~12% weekly. No send/merge/push; daily-capture still unsafe (queue/cap/disk/lock).
- No Parin ping.

## 2026-11-07 ~09:27 Asia/Bangkok — watch check
- main term_8e0aba64 working (D3+D6): subagent backend-builder running resumable-run tests (~8m); context ~46k; skip /compact
- D1/D4/D2/D5 + test-infra local commits already claimed done earlier this morning; D3/D6 still in progress
- workers #14–#18/#26 idle local-done unverified; left alone
- Claude rateLimits in brief stale-ish (session~26%/weekly~11%); no quota alert
- stayed quiet; no send/merge/push; no Parin ping; daily-capture still unsafe until queue cursor/cap/disk/lock

## 2026-11-07 ~09:33 Asia/Bangkok — Orca Bro watch
- main term_8e0aba64 was idle post D1/D4/D2/D5 + test-infra (local commits; ~93k/46%, skip /compact) but stuck ~26m on background Bash waiting for `^# fail` in task `bc5cohbx3.output` that already exited code 1 at ~09:13 (D2 verify UI row). Interrupted; wait pid gone.
- Nudged AFK continue for **D3** (#17 `pg_advisory_lock`) + **D6** (#26 fail loud when nearly all probes error). turn_started.
- Workers #14–#18/#26 idle local-done unverified — left alone. No merge/push/launchd/delete.
- Claude ~5% session / ~12% weekly. Daily-capture still unsafe (queue cursor/cap/disk/lock).
- No Parin ping.

## 2026-11-07 ~09:50 +07 — D3 + D6 done (local commits only)
- #17 `102febb` D3: `pg_try_advisory_lock(1, run.id)` on the run's held connection right after resume/start; second process throws "run N is already in progress", run.mjs exits 1; released in runPipeline finally / on disconnect. Clean export 12/12.
- #26 `b6fcf6d` D6: probe throws on network error (non-OK/non-HTML still null); build fails before saving when ≥90% of ≥50 probes errored; `probeErrors` in progress. Clean export 22/22.
- Incident: one #26 worktree test run used the branch's hardcoded shared `thai_ui_test` → dropped + recreated (oid 73522 → 80974). Test-only DB; main's test-infra (`008972a`) removes that fallback at merge.
- No merge/push/launchd/delete otherwise. Log left uncommitted (Orca Bro watch lines present). Idle for Orca Bro.

## 2026-11-07 ~09:45 Asia/Bangkok — Orca Bro watch
- main term_8e0aba64 idle after D3+D6 local commits (~100k/50%, skip /compact; done ~09:41). Discarded unsent draft that would have started merge (no merge auth).
- /clear + AFK handoff `/tmp/thai-ui-library-handoff.md`: capture-batch safety (hard cap 50, queue cursor, skip already-captured, lock, disk guard, quarantine.txt, docs). No merge/push/launchd/delete.
- Workers #14–#18/#26 idle local-done unverified — left alone.
- Claude ~6% session / ~12% weekly. Daily-capture still unsafe until this lands; prior 09:30 run was skipped on purpose.
- No Parin ping.

## 2026-11-07 ~09:58 Asia/Bangkok — Orca Bro watch
- main term_8e0aba64 working ~11m on AFK capture-batch safety (title ◑ Capture-batch.mjs unattended daily hardening; tool Bash; lastOutput 0m). Leave alone.
- WIP unchanged shape: scripts/capture-batch.mjs +187/−29, data/quarantine.txt new, orchestration-log dirty; daily-capture.md not yet updated this turn.
- Workers #14–#18/#26 idle local-done unverified — left alone.
- Claude brief ~26% session / ~11% weekly (may be stale). Disk ~197GB free.
- Daily-capture still unsafe until capture-batch safety lands. No Parin ping; no merge/push.

## 2026-11-07 ~10:05 +07 — capture-batch hardened (local commit only)
- `scripts/capture-batch.mjs`: LIMIT clamped to 50; disk guard `MIN_FREE_GB` (20) at start + before each site; pid lock `~/thai-ui-library-data/state/capture-batch.lock` (stale lock taken over); host ledger `state/captured-hosts.json` as the queue cursor; skip hosts already in today's `results.json`; 3 hard fails → `data/quarantine.txt` (counts in `state/hard-fails.json`).
- Verified with scratch state/out dirs: LIMIT=999 → 50; MIN_FREE_GB=100000 → exit 1; concurrent start → exit 1 "another run holds"; run 1 LIMIT=2 took finnomena + set.or.th, run 2 skipped them (`captured:2`) and took settrade + sec.or.th (sec.or.th hard fail, strike 1, not consumed); same-day rerun with dead-pid lock skipped `doneToday:2`; `.invalid` host quarantined on 3rd fail, 4th run skipped it.
- Real ledger at `~/thai-ui-library-data/state/` not created yet: first scheduled run starts at queue line 1. Routines still paused; no launchd/merge/push/delete. Idle for Orca Bro.

## 2026-11-07 ~10:06 Asia/Bangkok — Orca Bro watch
- main term_8e0aba64 idle ~2m after capture-batch safety local commit `a328eb6` (cap 50, lock, host ledger, quarantine, disk guard; scratch-verified). Context was ~106k/53% — skip /compact (<200k). /clear + AFK handoff `/tmp/thai-ui-library-handoff.md`: grow `data/seed/queue.jsonl` (≥200) via #26 `build-seed.mjs --dry-run` (no Postgres write), fix `daily-capture.md` (Grok Bot daily+weekly **enabled**, not paused), append log; local commit only.
- #16 term_f710d3a3 /clear + AFK D7 (`/tmp/thai-ui-library-d7-handoff.md`): consent selector click failures must not be silent.
- Workers #14/#15/#17/#18/#26 idle local-done unverified — left alone. #19 still blocked by open #18 (no spawn).
- Claude brief ~26% session / ~11% weekly; disk ~197GB free. Daily-capture script now safe; queue still 20 hosts until this AFK lands. No Parin ping; no merge/push.

## 2026-11-07 ~10:07 Asia/Bangkok — session watch
- main `term_8e0aba64` working (~1m) AFK grow queue.jsonl via #26 seed + fix daily-capture.md — leave alone
- #16 `term_f710d3a3` working (~1m) AFK D7 consent click not silent — leave alone
- Workers #14/#15/#17/#18/#26 idle local-done unverified — left alone; #19 still blocked by open #18
- Disk ~196GB free; no Parin ping; no merge/push; no /compact

## 2026-11-07 ~10:13 Asia/Bangkok — session watch
- main `term_8e0aba64` working (~6m) on gallery priority (Wireframing; context ~71k/35% — skip /compact). Seed dry-run from prior AFK interrupted by 10:11 gallery pivot; leave alone to finish bounded step then investigate #19/#24/#27.
- #16 idle after D7 local commit `ecf26f8` (consent click not silent) — unverified, left alone.
- Workers #14/#15/#17/#18/#26 idle local-done unverified — left alone. #19 still open (blur/publisher); not spawned this turn (main assessing gallery path).
- Claude ~7% session / ~12% weekly (status line); disk ~197GB free. No Parin ping; no merge/push; no new agents.

## 2026-11-07 ~10:45 Asia/Bangkok — queue grown + gallery-first plan (main session)
- Seed: `build-seed.mjs --dry-run --crux data/seed/crux/th-202609.csv.gz --out <scratch>` run in place in the #26 worktree (no Postgres write). 6000 probed, 1004 probe errors (~17%, under the D6 90% stop), 520 Products: Fintech 59, Banking 10, E-commerce 77, Government 78, Telecom 9, Travel 17, Food 14, Health 24, Education 77, Media 64, Utilities 13, Other 78.
- `data/seed/queue.jsonl` 20 → 520 hosts (capture-20 20 first, +500 new deduped by host, URL = host's CrUX origin; 31 without one use `https://<host>/`). Picker check with scratch ledger holding the first 20: `LIMIT=1` skipped `captured:20`, took line 21 (truemoney.com). Real ledger untouched.
- `daily-capture.md`: Grok Bot daily + weekly routines **enabled**; safety on `a328eb6`. Commit `96876a5` (main, local).
- 10:11/10:12 pivot: real clickable gallery for review **17:00 today**. Corpus/automation off the critical path.

### Gallery dependency plan (actual, not issue status)
- #27 gallery needs #24 query service + #19 blurred images. Neither needs #14–#18/#26: inputs are the 114 capture-20 shots (`~/thai-ui-library-data/captures/dry-run-20261106/shots/`) + existing flavor-rules tags (`prototypes/flavor-rules/data/`). #19's "blocked by #18" applies to wiring blur into the run, not to the blur/publish step itself.
- No integration permission on the critical path. Merging #14–#18/#26 not needed for the 17:00 review.
- Isolated Orca worktree `gallery-mvp` (branch `Parinno/gallery-mvp`, from `a328eb6`). Contract `docs/agents/gallery-contract.md` (`6680971`): published store + `library.json` (`sample: true`), servable = blur done ∧ not blocked ∧ not page-chrome; image route serves only servable public variants.
- Parallel workers in that worktree: (A) YuNet blur publisher → `~/thai-ui-library-data/published-sample/`, with by-eye check for missed faces; (B) `src/library-query.mjs` + Next.js `gallery/` (home, Flavor index/detail, Product teaser, Screen detail ←/→, About, Takedown placeholder, login prompt), fixture tests without Postgres.

### Milestones
- 14:00 functional gallery on real blurred sample store, tests + build green.
- 14:00–16:00 polish; 390px + 1440px QA; image loading/nav; loading/empty/error; keyboard.
- 16:00–17:00 fix regressions; hand Parin the run command + screenshots. No merge/push/deploy.

## 2026-11-07 ~10:45 Asia/Bangkok — gallery functional (ahead of 14:00 milestone)
- `Parinno/gallery-mvp` (local only): `6680971` contract, `bb68cf7` query service + 14 tests (no Postgres), `fb98d69` YuNet blur + pytest (6 pass, mutation-checked), `62477d7` sample publisher (`npm run publish:sample`), `a6c6d66` + `06fb646` Next.js gallery.
- Published store `~/thai-ui-library-data/published-sample/`: 57 full-page shots (10 sites) → 177 Screens, 177 blur done / 0 failed, 176 faces blurred, 13 page-chrome hidden, 40 Flavors. `sample: true`. Main session spot-checked full-res finnomena + innovestx tiles by eye: faces blurred; only ~20px avatar silhouettes remain, not identifiable.
- Gallery prod build on :3140 against the real store. Image route 404s traversal, full-res keys and `full` variant. Bug: unknown Flavor/Screen URLs answer HTTP 200 with the not-found page.
- Polish phase started early: independent UI/UX QA + WCAG review running; fixes follow. Known: home sample all one site, Flavor names English-only (no Thai names in repo data), products named by domain.
- No merge/push/deploy. Critical path needs no integration permission.

## 2026-11-07 ~10:50 Asia/Bangkok — gallery polish pass done (review-ready ahead of 17:00)
- Independent UI/UX QA (13 items) + WCAG 2.2 AA review (11 items, no AA blockers) → one fix pass on `Parinno/gallery-mvp`: `51642c7` Thai Flavor names (`data/flavor-names-th.json`, publisher rerun: 177 done, keys unchanged), `92e95d3` `getScreenSize`, `fff1423` real 404s + Thai UI names + varied home sample + Flavor index grouping + tile sizes, `f6facff` a11y/tap targets/header/contrast.
- Verified: `test:query` 15/15, pytest 6/6, `next build` green; `/flavors/nope` `/screens/nope` `/products/nope` → 404 (cause: root `loading.tsx` streamed 200 before `notFound()`; removed); image route 404s full/made-up/traversal keys; 390 + 1440 screenshots of every page, 0 broken images, no horizontal scroll; main session eyeballed screen detail 390 + Flavor index 1440.
- Run: `cd ~/orca/workspaces/thai-ui-library/gallery-mvp/gallery && npm run build && npm start` → http://localhost:3140 (currently running).
- Known gaps: no route-level loading skeleton (removed for correct 404 status); Takedown/login are placeholders; products named by domain, categories null; prev/next limited to public cap 12; query service not yet behind MCP (#24 remainder).
- Approval needed later (not now): merge `Parinno/gallery-mvp` into main. No merge/push/deploy done.

## 2026-11-07 Asia/Bangkok — UX review fixes: main session owns implementation
- Scope (t36u/t37u via ORCH): findability on /flavors, truthful login/member affordances, return/prev-next context on Screen detail, home CTA scent, detail metadata disclosure, mobile zoom of the same blurred public image, image load failure/retry.
- Worktree `gallery-mvp` only (`Parinno/gallery-mvp` from `f6facff`). No new workers, no merge/push/deploy/delete. Keep face-blur-only image route and real 404s (no loading.tsx).
- New QA evidence will go to `gallery-mvp/qa/ux-review/` (bounded Playwright runs).

## 2026-11-07 Asia/Bangkok — UX review fixes landed (main session, `gallery-mvp`, local only)
- Commits: `4a8cebf` UX changes, `c2d7ca9` browse-flow check (`gallery/qa/browse-flow.mjs`, bounded: 15s per step, 240s watchdog).
- Fixed:
  - P1 findability: labelled finder on /flavors (Thai/English, count, clear + Escape, no-results recovery with top types, `?q=` kept; works without JS via GET). Device/product filters on Flavor pages *inside* the public sample (cap unchanged), counts, clear, empty state.
  - P1 truthful affordances: header sign-in and every login CTA removed. A `PublicLimit` note says what is held back and that membership is not open. `/login` stays reachable only by direct URL and says it is not open. No fake takedown submission (placeholder unchanged). Home lead no longer claims banks/shops/government sites.
  - P1 return/comparison: Screen page reads `?in=` / `device` / `product`, all validated against the library (edited links fall back to the Flavor sample; no outside URLs built). Prev/next and ←/→ follow that list, the position names its scope ("2 / 7 ในหน้ารายการกองทุน · มือถือ"), and the back link returns to the list anchored at the card. Found and fixed a race: a quick → then ← stepped from the Screen being left. The new check failed on the old handler (desktop landed on `t0`) and passes with the guard.
  - P2 scent: home CTAs say "ดูตามประเภทหน้า" / "ดูประเภทหน้าทั้งหมด".
  - P2 disclosure: Thai-text ratio moves into a "รายละเอียดเพิ่มเติม" disclosure (sample has null ratios, so it is not shown).
  - P2 screenshot task: "ขยายเต็มขนาดภาพ" shows the same blurred public image at its own width when it is shrunk. Escape fits it; arrows scroll the zoomed image rather than change Screen.
  - Image loading shimmer, and a failed state with retry (cards: message only).
- Verified:
  - `node gallery/qa/browse-flow.mjs`: 86/86 at mobile390 + desktop1440. Covers finder → type → filter → screen (real image loaded, `/img/public/` only) → ←/→ → zoom → back link with filter + anchor → browser Back keeps filter/scroll → direct entry → edited context → blocked image + retry → 404s → full-res route 404. Also no overflow, no broken images, targets ≥44px on the Screen page, 3px focus ring, no console errors.
  - `test:query` 15/15, pytest 6/6, `next build` green.
- Evidence: `~/orca/workspaces/thai-ui-library/gallery-mvp/gallery/qa/ux-review/` (14 PNGs + `results.json`, gitignored). Main session viewed: mobile390 screen, finder results, desktop1440 filtered Flavor page. Fixed from that look: pager labels wrapping at 390px, duplicate clear control (native ×), blank lazy previews.
- Deferred: cards in a Flavor still repeat the Flavor name (redundant on that page); no route-level loading skeleton (kept off for real 404s); takedown form and membership not built; product names are domains.
- Server: http://localhost:3140 running on `c2d7ca9`. No merge/push/deploy.

## 2026-11-07 Asia/Bangkok — parent visual critique round 2: main session owns fixes
- Parent read 10 current screenshots (home, finder results, filtered Flavor, Screen, zoomed; 390 + 1440). Verdict: usable, reviewable foundation, not great yet. Strengths to keep: neutral/green look, readable hierarchy, simple nav, metadata placed progressively.
- Scope (t37u, ORCH follow-up):
  - P1 preview crop/scent: check "ราคา NAV กองทุน" and "ตารางกองทุนแนะนำ"
  - P1 blank mobile previews: is it capture timing or a real bug?
  - P1 card captions: lead with product/source and a distinguisher
  - P2 zoom pan hint and fit action
  - P2 mobile card density
- Same worktree/branch `Parinno/gallery-mvp`. No new workers, merge, push, deploy, delete or spend. Keep the blurred-only image route, public cap, real 404s and browse context.

## 2026-11-07 Asia/Bangkok — round-2 critique fixes and English copy landed (main session, `gallery-mvp`, local only)
- Owner t39u (11:17) added: all gallery-owned text in English; visual redesign can wait. Queued after round 2, which continued.
- Commits:
  - `c6ef487` query service `getScreenSource` (page title, path, section n of m; outside the seven-field result; test watched red first)
  - `5f7c26e` crops, captions, zoom, density, QA
  - `951cb2f` English
- P1 crop/scent:
  - Classification was not wrong; the cause was cropping 2576px-tall Screens from the top. Checked by eye on contact sheets of all 25 multi-Screen types.
  - "fund NAV prices": the preview was the KTAM award banner; it is now the BBLAM NAV table.
  - "fund lineup grid": the preview was a Finnomena e-voucher promo; it is now "The Explorer" lineup.
  - 18 of 25 previews now use a hand-picked Screen and crop (`gallery/lib/representative-crops.ts`), plus 2 card crops. Nothing was reclassified or invented. The crops need rechecking after a recapture.
- P1 blank mobile cards: QA artifact, not a runtime bug. A full-page screenshot does not scroll, so lazy images were still loading. Proof: scrolling each card into view loaded 25/25, 9/9 and 8/8. QA now scrolls and awaits `decode()` before shots and takes scrolled phone views.
- P1 comparison: cards on a page type's list lead with the product (domain; no invented names), then the source page title, then device and "Section n of m". All 7 fund-list captions are distinct and none repeats the type.
- P2 zoom:
  - Image pans sideways only; the page scrolls normally, so there is no nested scroll trap.
  - Sticky bar with a primary "Fit to screen" button and ‹ › pan buttons that disable at the ends.
  - Edge shading where more is hidden; focus moves to the image, so arrow keys pan.
  - No written hint: the owner's UI-copy rule bans how-to helper text, so the affordance is visual.
- P2 density: Screen cards use 2 columns at 390, about 3× less scrolling. Captions were checked by eye. Page-type previews stay 1 column.
- English: nav, headings, buttons, finder, filters, counts, page-type names (English `name`), captions, details, empty/error/loading states, notices, footer, metadata, aria labels; `<html lang="en">`; en-GB dates. Kept as published: source page titles (`.source-text`) and screenshot pixels. The finder still matches Thai names.
- Verified:
  - `browse-flow` 154/154 at 390 + 1440: English-only check on 9 pages, decode after scroll, the 2 exact previews, distinct captions, zoom pan/keyboard/fit, filter context, 404s, full-res route closed. The English gate was watched failing on a Thai word put in the footer, then restored.
  - `test:query` 16/16, pytest 6/6, `next build` green. 390 screenshots eyeballed for English fit.
- Evidence: `gallery-mvp/gallery/qa/ux-review/` (26 PNGs + `results.json`). Server http://localhost:3140 on `951cb2f`.
- Unresolved:
  - 7 page types still crop from the top; they looked acceptable.
  - Per-card crops cover only 2 cards.
  - Product names are domains.
  - The look is unchanged (owner: redesign can wait); the "T" brand mark replaced "ก".
  - Takedown and membership are not built.
- No merge/push/deploy/delete/spend.

## 2026-11-07 12:20 — main session takes owner t40u: gallery visual, image and motion redesign (plan before edits)

- Owner t40u (12:15) supersedes the t39u deferral. Scope: home, page-type index, results, Screen detail. Branch `Parinno/gallery-mvp` (worktree `gallery-mvp`). Local commits only; no merge/push/deploy/spend/signup/data changes.
- Ownership:
  - The main session owns every edit.
  - A read-only visual critic has finished (no edits).
  - A read-only image auditor is running (no edits, published blurred sample only).
  - No other agent works in `gallery-mvp`; that was checked with `orca terminal list`.
- Skills loaded: hallmark (redesign verb, multi-page flow, plus typography, color, layout, motion, responsive, anti-patterns and the catalogue/ecosystem macros), interface-craft (design-critique, storyboard-animation), animations (patterns, techniques), orca-cli.
- Direction: a utilitarian, image-first reference workbench in Hallmark's modern-minimal genre. One locked system across pages, written to `gallery/design.md`.
  - Colour: cool near-white paper, neutral image wells, ink, and one cobalt accent used only for links, focus and the current state.
  - Type: IBM Plex Sans Thai, with IBM Plex Mono for counts and data only.
  - Page shapes: home is an Ecosystem Index (one positioning line, a page-type rail, then a per-product rail; no marketing hero). Index and results are a Catalogue. Detail is a Workbench (image stage first, slim toolbar, facts rail).
  - Images: one frame per device (desktop 16:10, mobile 9:16, page-type preview 3:4). Results are grouped by device, and one card per captured page shows its section count instead of n scattered "Section" cards.
- Motion: React 19.3 `<ViewTransition>`, built in, no new dependency.
  - Card → detail shared-image morph and back.
  - Cards reflow on filter change.
  - Zoom fit ↔ full-size morph.
  - Press feedback.
  - All under 300ms, transform/opacity only, hover only on real hover devices, focus instant.
  - `prefers-reduced-motion` disables every animation, fades included.
- Expected files:
  - MODIFY:
    - `gallery/app/{globals.css,layout.tsx,page.tsx}`
    - `gallery/app/flavors/{page.tsx,[id]/page.tsx}`
    - `gallery/app/screens/[id]/page.tsx`
    - `gallery/app/products/[id]/page.tsx`
    - `gallery/components/{screen-card,screen-grid,screen-image,screen-viewer,flavor-finder,site-header,site-footer,sample-strip,public-limit}.tsx`
    - `gallery/lib/{tile-frames,home-sample,browse-context,words}.ts`
    - `gallery/qa/browse-flow.mjs`
  - CREATE:
    - `gallery/design.md`
    - `gallery/.hallmark/log.json`
    - `gallery/lib/capture-flags.ts` (flags blocked or blank captures, kept out of featured spots)
    - `gallery/lib/page-groups.ts`
    - `gallery/qa/visual-redesign/` (capture script plus before/after evidence)
  - DELETE: none.
- Image boundary: only the published, face-blurred public files. The baked-in sample watermark stays. No originals or full-resolution files, no new capture unless the audit shows it is needed.
- Evidence plan:
  - before/after at 390 and 1440, plus 320/375/414/768
  - decoded, scrolled below-fold shots
  - source-vs-render image audit
  - keyboard and reduced-motion proof
  - a short real Playwright recording of card → detail
  - browse-flow, query, face-blur tests and build
  - Hallmark slop test and a fresh-eye critique before reporting

## 2026-11-07 12:26 — Orca Bro watch (quiet)

- Main `term_8e0aba64` still owns t40u visual/image/motion redesign on `Parinno/gallery-mvp`; mid-turn (QA shell + prior critic/image audits done).
- Uncommitted WIP matches the 12:20 plan (design.md, globals/layout/pages/components, capture-flags/page-groups/view-names, qa/visual-redesign before+wip). Baseline commit still `951cb2f`.
- Gallery http://localhost:3140 up (node listening); home/flavors serving redesigned chrome. No intervention, compact deferred until idle (context ~267k), no merge/push/deploy.

## 2026-11-07 12:32 — Orca Bro watch (quiet)

- Main `term_8e0aba64` still owns t40u visual/image/motion redesign on `Parinno/gallery-mvp`; mid-turn motion proof (Playwright `motion-check.mjs` + recording; browse-flow already 162/162). Critic + image-auditor subagents previously done.
- Uncommitted WIP on gallery-mvp (baseline still `951cb2f`): design.md, globals/layout/pages/components, capture-flags/page-groups/view-names/flavor-*, qa/visual-redesign (before@12:19, wip, motion-card-to-screen.webm@12:31).
- Gallery http://localhost:3140 up (node:49961); home/flavors 200, /flavors/nope 404. Context footer ~288k/144% but mid-turn — compact deferred until idle (>200k rule). Secondary #14–#18/#26 idle local-done left alone. No intervention, no merge/push/deploy.

## 2026-11-07 12:35 — Orca Bro watch (quiet)

- Main `term_8e0aba64` still owns t40u visual/image/motion redesign on `Parinno/gallery-mvp`; **progressing** (status running; agentWait none; lastOutput now).
- Stage advanced since 12:32:
  - Local commits `ea85f6e` (image-first workbench redesign) + `359a73e` (browse-flow/motion/reduced-motion check). Dirty WIP: `globals.css`, `screens/[id]/page.tsx`, `design.md` (slop-test fixes).
  - browse-flow **162/162**; motion-check **11/11** (card↔detail/zoom/filter morphs ≤260ms; reduced-motion off). Recording `motion-card-to-screen.webm` present.
  - After evidence landing in `gallery/qa/visual-redesign/after/` (~36 PNGs across 320–1440); before@12:19 still there.
  - Hallmark slop-test flagged 6 issues (inline colour, spacing, prose measure, unpressed chips, sticky z, mono in dates) — main fixing + rebuild; independent critic + Playwright UI-check subagent running in parallel.
- Gallery http://localhost:3140 up (node:59838); home/flavors 200. Context mid-turn — no /compact.
- Secondary #14–#18/#26 idle local-done left alone. No intervention, no merge/push/deploy/send.

## 2026-11-07 12:45 — checkpoint: gallery redesign first pass is ready for independent visual review

- Owner t40u. Branch `Parinno/gallery-mvp`. Commits:
  - `ea85f6e` redesign
  - `359a73e` QA and motion checks
  - `04ce5f2` token and scale fixes
  - `2e29f9f` image audit
- Running at http://localhost:3140 on `2e29f9f`. Not merged, pushed or deployed.
- Review these, all under `gallery-mvp/gallery/qa/visual-redesign/`:
  - Before: `before/` (desktop1440-*, mobile390-*).
  - After: `after/<320|375|390|414|768|1440>-<route>.png`, full page, every image scrolled into view and decoded first.
  - Recording: `motion-card-to-screen.webm`, a real Playwright run of card → Screen → zoom → back → filter.
  - Results: `motion-results.json`, `image-audit.json`.
- Checks so far:
  - browse-flow 162/162 at 390 + 1440, plus new checks: nothing broken is featured, and a page's sections show in order.
  - motion 11/11: morph ≤ 300 ms; reduced motion runs none.
  - query 16/16, face-blur 6/6, `next build` green.
  - No horizontal overflow at 320/375/390/414/768/1440.
- Image audit:
  - 134 image requests, all `/img/public/`, all byte-identical to the published files.
  - Desktop public files are 720 px, half the 1440 capture. On a 2× screen the detail image is upscaled 2×, and the gallery cannot fix that. A wider public variant is a policy call, not made.
- A fresh read-only critic is reviewing the after shots. Fixes from it follow before the final report.

## 2026-11-07 12:38 — Orca Bro watch (quiet)

- Main term_8e0aba64 still owns t40u visual/image/motion redesign on Parinno/gallery-mvp; **progressing** (critic triage done; mid-shipping 6 high-impact fixes).
- Since 12:35 checkpoint:
  - Local commits through e6ab037 (card cover = best non-blurred section) on top of ea85f6e / 359a73e / 04ce5f2 / 2e29f9f.
  - Independent critic finished; triage in flight: zoom toolbar mobile, mobile Screen rail at 1440, unify card data line, wrap filter chips, show all home products with usable Screen, header declutter (drop TH badge).
  - Dirty WIP (7 files): screens/[id]/page.tsx, flavor-card, sample-strip, screen-card, screen-viewer, site-header, home-sample.ts.
  - Evidence already on disk: after/ 36 PNGs (320–1440), motion-card-to-screen.webm, motion 11/11, image-audit 134/134 public identical, browse-flow 162/162 prior to this fix round.
- Gallery http://localhost:3140 up (node:64312). Context footer ~335k dump-zone but **mid-turn** — compact deferred until idle (>200k rule).
- Secondary #14–#18/#26 idle local-done left alone. No intervention, no merge/push/deploy/send.

## 2026-11-07 13:05 — gallery redesign: critique round done, ready for owner and independent visual review

- Owner t40u. Worktree commits on `Parinno/gallery-mvp`:
  - `ea85f6e` redesign
  - `359a73e` QA and motion checks
  - `04ce5f2` token and scale fixes
  - `2e29f9f` image audit
  - `e6ab037` card covers
  - `93be7c5` critique fixes
  - `a8efa3d` results
  - `0d2efc3` QA timing
- Running on http://localhost:3140 (`0d2efc3` build). Not merged, pushed or deployed.
- Files:
  - Modified and created as planned at 12:20. Also created `gallery/lib/{flavor-previews,view-names}.ts` and `gallery/components/{flavor-card,site-search}.tsx`.
  - Also modified `.gitignore`: evidence PNG and webm stay local.
  - Deleted: none.
- What changed:
  - Home: discovery rails (page types, a page from each product, products) replace the marketing hero; on phones the rails swipe, and the page is about 2.8× shorter.
  - Cards: one card per captured page, desktop and mobile in separate grids with one frame each, and the same three lines everywhere (title / subtitle / "n of m sections").
  - Covers: a page's cover is its hand-picked or unblurred section.
  - Screen page: Previous/Next and zoom sit on the image; the page's sections are shown in order (under the image for desktop, in the rail beside it for mobile).
  - Capture failures: the block and blank pages are never featured and are labelled "Capture problems"; 5 popup- or blur-covered tiles are kept out of featured spots.
  - Zoom is offered only when the public file is wider than the image as shown.
- Motion: the card → Screen image morph and its reverse, cards moving on filter change, and the fit ↔ full-size morph. 160–260 ms, view transitions, no new dependency. Reduced motion runs none.
- Checks:
  - browse-flow 162/162 at 390 + 1440 (3 consecutive clean runs after the timing fix)
  - motion 11/11 (`motion-results.json`, recording `motion-card-to-screen.webm`)
  - image audit: 136 requests, all public and byte-identical
  - query 16/16, face-blur 6/6, build green
  - no overflow at 320/375/390/414/768/1440
  - Hallmark slop test: fixed one inline colour, off-scale spacing, the prose measure, pressed states, sticky z-order and monospace scope
  - two read-only critics (before and after); top items fixed
- Evidence: `gallery-mvp/gallery/qa/visual-redesign/{before,after}/` and `browse-flow/`.
- Limits, not fixed:
  - The watermark is baked into the published pixels (≈3%, by the auditor's estimate); changing it needs a republish and a policy decision.
  - Desktop public files are 720 px, half the 1440 capture: about 7 px text, and upscaled 2× on a 2× screen.
  - Face-blur false positives on `scbam.com__fund__desktop__t0` and `dime.co.th__account__mobile__t2`.
  - The scbam fund list's five sections are one long list.
  - Previews for News list and Document download list are weak (not hand-picked).
  - Rail screenshots at phone width show the rails scrolled, because the screenshot script scrolled each image into view.
  - A key press during the ≤ 260 ms morph after landing on a Screen is ignored by the one-step guard.
  - The count of 164 is 177 captures minus 13 `page-chrome` tiles; 40 page types includes the 2 capture-problem types.

- Correction: the entry above headed 13:05 was written at 12:43, and the checkpoint headed 12:45 was written at about 12:33.

## 2026-11-07 12:45 — Orca Bro watch (delivery → parent review)

- Main term_8e0aba64 **idle then /compact** after t40u redesign delivery at ~12:43 (context was 352k/176% >200k).
- gallery-mvp HEAD `0d2efc3` local-only; main orch log through `aaecdcf`. Gallery http://localhost:3140 (node:69447) home/flavors 200, /flavors/nope 404.
- Evidence ready: `gallery-mvp/gallery/qa/visual-redesign/` before/26 after/42 PNGs, motion-card-to-screen.webm (~1.6MB), motion 11/11, image-audit 136 public identical, browse-flow-results.json 162 entries (watcher saw 1 ok:false — parent must verify).
- Dirty left: gallery-mvp orchestration-log.md + untracked browse-flow/ dir.
- Secondary #14–#18/#26 idle local-done left alone. No merge/push/deploy/send. Handed to parent for independent visual review + Parin delivery.

## 2026-11-07 12:48 — Orca Bro watch (quiet: rapid-nav fix in flight)

- Main term_8e0aba64 **WORKING** post-compact (~106k): parent CRITICAL rapid-nav regression (browse-flow 161/162, quick then back race) — reproducing via gallery/qa/visual-redesign/wip/race.mjs (~1m shell). Not stuck.
- Parent additive visual critique queued/in-flight alongside (1440 sparse flavors, 390 density/rail clip, image-policy limits) + watchVideo notes (zoom toolbar occlusion at 00:02; hard-cut cadence TBD). Leave alone — no duplicate send/workers.
- gallery-mvp HEAD 0d2efc3 local; :3140 node:69447 home/flavors 200. Dirty: orch-log + untracked browse-flow/ + parent-review-1246.zip (do not commit zip).
- Secondary #14–#18/#26 idle left alone. No WakeParent / merge / push / deploy.

## 2026-11-07 12:57 — Orca Bro watch (quiet: critique fixes in flight)

- Main term_8e0aba64 **WORKING** (~149k/74% dump-zone footer; actual <200k so no /compact). Rapid-nav race fix committed as gallery-mvp `7711dc1` (browse-flow 170 incl. strict quick-step + 50/50 stress). Mid-turn on parent visual/video critique: zoom stage clip (no toolbar occlusion), sparse page-type layouts, flavor-card data-line wrap; dirty WIP on globals.css / screen-grid / screen-viewer / flavor-card + orch-log. Fresh after-fix/vp/zoomframes evidence landing under `gallery/qa/visual-redesign/wip/`.
- Gallery http://localhost:3140 live; Mac-only. Secondary #14–#18/#26 idle local-done left alone.
- Leave alone — no duplicate prompt/workers. No WakeParent / merge / push / deploy. Prior 12:45 evidence handoff to parent still stands; wait for this critique round to settle before re-review.

## 2026-11-07 13:10 — Orca Bro watch (quiet: final evidence shots in flight)

- Main term_8e0aba64 **WORKING** post-critique on Parinno/gallery-mvp (HEAD `7711dc1` + dirty critique/motion/rail WIP). Mid-turn Playwright `shots.mjs` → `qa/visual-redesign/final` at 320/375/390/414/768/1440. Leave alone — no duplicate send.
- Fresh QA already on disk this turn: browse-flow **172/172** (`browse-flow-results.json` ~13:08), motion **18/18** + webms (normal / reduced / slow4x ~13:06–13:07), image-audit 136 public identical (~13:09). Gallery :3140 node:11202 home/flavors 200.
- Dirty (do not commit zip): globals.css, page.tsx, flavor-card, screen-grid, screen-viewer, browse-flow.mjs, motion-check/results, shots.mjs, orch-log; untracked `rail-focus.tsx`, browse-flow/, parent-review-1246.zip.
- Context footer ~197k dump-zone (<200k) — no /compact. Secondary #14–#18/#26 idle local-done left alone.
- No WakeParent / merge / push / deploy. Prior parent-review handoff stands; wait for final/ shots + local commit before re-wake for independent visual review.

## 2026-11-07 13:12 — Main (t40u): rapid-navigation regression fixed, parent visual and video critiques actioned

- **The earlier report was wrong.** The committed `browse-flow-results.json` (12:40) read 161/162, not the 162/162 reported. The failing check was desktop1440 "quick → ← acts once", which landed on `scbam.com__fund__mobile__t0`. The 3-of-3 passes came from runs made after `0d2efc3`, and their JSON was never committed.
- **Root cause.** `screen-key-nav.tsx` ignored every key pressed while a navigation was loading (`isMoving`), so → then ← lost the ←. Reproduced 15 of 15 times. The pointer path had the same flaw: two quick clicks on Next went one Screen, not two. A lost press is a defect, not a timing quirk, so the old check's "← may be ignored" pass was wrong.
- **Fix** (`7711dc1`). A shared intent chain (`components/screen-steps.tsx`). Each key press or pager click steps from the Screen being navigated to, and the newest navigation replaces any still loading. Intermediate Screens that never render stay out of history. No arbitrary waits, and the 500 ms settle was removed from the test.
  - New checks: quick → ← lands on the start Screen; → → ← lands one Screen on, with the pager matching; two rapid real mouse clicks go two Screens on; browser Back afterwards stays in the list.
  - On the old build they fail at both widths (4 of 5 fail per width). With the fix they pass, and a stress repeat (`qa/visual-redesign/rapid-steps.mjs`, 50 runs) ended exactly as intended every time.
- **Video critique.**
  - The zoom did overflow: it ran as a page-level view transition, drawing over the facts and section strip. Reproduced from runtime frames.
  - Fix (`3d87cef`): a transform-only animation inside the stage, which clips it.
  - That work found a second bug: the built CSS writes the duration as `.26s`, which was read as 0.26 ms, so zoom was effectively not animated. Fixed.
  - The motion check now tests containment by hit-testing the toolbar and facts on every frame while the zoom runs.
  - The "hard cuts" were not missing motion: at 25 fps each transition spans 5–7 changing frames.
  - A real craft flaw was fixed: the card crop and the full image ghosted during the morph, so the hand-over is now 120 ms. A faint copy remains for about 2 frames in the 4× slow recording.
- **Composition critique** (`a8e1ff5`). 25 of 40 types have one or two pages per device.
  - At ≥ 56.25rem, groups with few cards size them to the image: desktop ≤ 720px, matching the public file, and mobile ≤ 340px.
  - At ≥ 75rem, one desktop page sits beside up to two mobile pages. Fund list keeps its 3 pages, with no invented cards.
  - On `/flavors` at 390, the 2-column previews were judged at viewport scale: page patterns are recognisable (PDF rows, fund grid, timeline). The dangling "·" is fixed.
- **Rails at 390** (`6e4a55b`). On a fresh load the first card is aligned at 16px with the next one peeking. The clipped leading card came from the capture script, which scrolled rails sideways while loading images.
  - The script now scrolls only vertically, and adds viewport shots and a separate swiped shot.
  - Found and fixed: Tab left a focused rail card mostly off-screen. It is now brought fully into view, and browse-flow checks this.
- **Image quality: policy blocker, not fixable in markup.**
  - Desktop public files are 720px wide, from a 1440 CSS-px capture. The audit measures 0.5 file px per device px on retina at 1440, a 2× upscale wherever a desktop Screen is shown at its 720px cap. Mobile public files are 720px, from a ~390px capture, so they are near or above 1:1 at our sizes.
  - The tiled watermark is baked into every public pixel (about 3%) and crosses small text.
  - **Decisions needed from the owner:**
    1. Allow a 1440px-wide public desktop variant, or keep 720.
    2. Whether the watermark can be lighter, smaller or corner-only, which would mean republishing.
    3. Rerun face-blur on the two false positives (`scbam.com__fund__desktop__t0`, `dime.co.th__account__mobile__t2`).
  - Nothing was lifted, removed or republished.
  - Weak covers: at viewport scale the News list and Document download list previews now read as their patterns, so no change was made.
- **Final results.**
  - browse-flow: 172/172, three consecutive runs.
  - motion: 18/18, normal, quarter-speed and reduced motion.
  - image audit: 136 requests, all public, hash-identical.
  - node tests 21/21, pytest 6/6, tsc and build green.
  - No overflow at 320/375/390/414/768/1440.
- **Evidence** (`gallery-mvp/gallery/qa/visual-redesign/`):
  - `final/` (full-page plus `-viewport`, plus `390-home-rail-swiped` and the like, for 6 widths)
  - `motion-card-to-screen.webm` (normal), `motion-card-to-screen-slow4x.webm`, `motion-reduced.webm`
  - `browse-flow-results.json`, `motion-results.json`, `image-audit.json`, `browse-flow/`
  - `after/` and the parent's box copy are pre-fix evidence.
- **Commits** (gallery-mvp, local only): `7711dc1` `3d87cef` `a8e1ff5` `6e4a55b` `cf41ed1`. `parent-review-1246.zip` is left untracked and not committed. No merge, push or deploy.

## 2026-11-07 13:14 +07 — Orca Bro watch (delivery → parent)

- Main term_8e0aba64 **IDLE** after critique-fix delivery (~13:13). Done report: rapid-nav  + zoom/morph  + sparse  + rail-tab  + refresh  on Parinno/gallery-mvp.
- QA this settle: browse-flow **172/172** (3 consecutive), motion **18/18** (normal / slow4x / reduced webms), image-audit **136** public hash-identical, node 21/21, pytest 6/6, tsc+build green, no overflow 320/375/390/414/768/1440.
- Evidence:  (64 PNGs), motion webms, browse-flow-results / motion-results / image-audit JSON. Older  +  are pre-fix.
- Image quality **blocked by asset policy** (not code): desktop public still 720px (2× stretch on retina). Needs Parin decision: (1) allow 1440px public desktop vs keep 720, (2) watermark lighter/smaller/corner-only (republish), (3) re-blur false positives  + .
- Terminal draft present: "Keep desktop at 720px and the watermark as is" — **left untouched** (may be Parin typing). Context footer **210k dump-zone**; /compact deferred while draft sits.
- Gallery http://localhost:3140 live (node:11202) home/flavors 200. Secondary #14–#18/#26 idle left alone.
- Handing completed visual settle + policy questions to parent for independent review / Parin. No merge/push/deploy/send.

## 2026-11-07 13:18 +07 — Orca Bro watch (quiet: unchanged)

- Main term_8e0aba64 still **IDLE** (agent done) after ~13:13 critique-fix settle. gallery-mvp HEAD `cf41ed1` unchanged. Gallery :3140 home/flavors 200.
- Same unsent draft: "Keep desktop at 720px and the watermark as is" — left untouched. Context still ~210k; /compact still deferred while draft sits.
- Image-policy Q1–Q3 still open (draft covers keep-720 + keep-watermark intent; face-blur Q3 unanswered). No new authorized work to advance without submitting/overwriting draft.
- Secondary #14–#18/#26 idle left alone. No terminal send / compact / merge / push / deploy. No WakeParent (unchanged since 13:14 handoff).

## 2026-11-07 13:22 +07 — Orca Bro watch (delivery → parent: critique-fix settle + policy)

- Main term_8e0aba64 still **IDLE** (agent done ~13:13) after t40u critique-fix. gallery-mvp HEAD `cf41ed1` local unchanged. Gallery :3140 home/flavors 200.
- Unsent draft still: "Keep desktop at 720px and the watermark as is" — **left untouched** (may be Parin typing; covers Q1+Q2 keep intent only). Context footer 210k dump-zone; /compact deferred while draft sits.
- QA/evidence unchanged: browse-flow 172/172×3, motion 18/18 + normal/slow4x/reduced webms, image-audit 136 public OK, final/ 64 PNGs. Secondary #14–#18/#26 idle left alone.
- Image-policy Q1–Q3 still open (delivery-blocking). Prior 13:14/13:18 watches logged handoff without WakeParent — waking parent now for independent review + Parin/Agent Ops policy questions. No terminal send / compact / merge / push / deploy.

## 2026-11-07 13:33 +07 — Orca Bro watch (quiet: unchanged)

- Main term_8e0aba64 still **IDLE** (agent done ~13:13) after t40u critique-fix. gallery-mvp HEAD `cf41ed1` local unchanged. Gallery :3140 home/flavors 200.
- Unsent draft still: "Keep desktop at 720px and the watermark as is" — **left untouched**. Context footer 210k dump-zone; /compact deferred while draft sits.
- Image-policy Q1–Q3 still open. 13:22 already WakeParent for review+policy — no re-wake.
- Secondary #14–#18/#26 idle left alone. No terminal send / compact / merge / push / deploy.

## 2026-11-07 13:42 +07 — Orca Bro watch (blocker → parent: t42u Mobbin undelivered + draft)

- Main term_8e0aba64 still **IDLE** (agent done ~13:13) after t40u critique-fix. gallery-mvp HEAD `cf41ed1` unchanged. Gallery :3140 home/flavors 200.
- Unsent draft still present via `terminal read`: "Keep desktop at 720px and the watermark as is" — **left untouched** (must not submit/overwrite).
- Context footer **210k** (105% dump-zone); /compact deferred while draft sits (rule would allow >200k otherwise).
- Journal notes t42u (~13:34) Mobbin-like Mobile/Desktop mode on same gallery page was acknowledged / “assigned” to existing main — **but no prompt landed**: agent still idle, no Mobbin orch entry, HEAD unchanged. Cannot advance on main without overwriting draft.
- QA/evidence unchanged: browse-flow 172/172×3, motion 18/18, image-audit 136 public, final/ 64 PNGs. Image-policy Q1–Q3 still open (draft text covers keep-720 + keep-wm intent only; face-blur Q3 unanswered).
- Secondary #14–#18/#26 idle left alone. No terminal send / compact / merge / push / deploy.
- Waking parent: complete t42u assignment without clobbering draft, or decide draft fate (submit as owner Q1+Q2 vs clear) then advance Mobbin + optional /compact.

## 2026-11-07 13:50 +07 — Orca Bro watch (quiet: unchanged)

- Main term_8e0aba64 still **IDLE** (agent done ~13:13) after t40u critique-fix. gallery-mvp HEAD `cf41ed1` unchanged. Gallery :3140 home/flavors 200.
- Unsent draft still: "Keep desktop at 720px and the watermark as is" — **left untouched**. Context footer 210k dump-zone; /compact deferred while draft sits.
- t42u Mobbin Mobile/Desktop mode + t43u Impeccable still **not delivered** (blocked on draft; awaiting Parin answer on t43s3 draft-fate widget). Image-policy Q1–Q3 still open.
- Prior 13:22/13:39/13:42 WakeParent — **no re-wake**. Secondary #14–#18/#26 idle left alone. No terminal send / compact / merge / push / deploy.

## 2026-11-07 13:16 — Main (t42u/t43u received): device modes + Impeccable critique, paused for /compact

- Received owner t42u (explicit Mobile/Desktop mode, Mobile default, carried through every route) and t43u (Impeccable init → critique → fixes, evidence under `gallery/qa/device-modes-impeccable`).
- Image policy unchanged: 720px desktop public, baked watermark and face blur kept. The UI draft "Keep desktop at 720px…" was not treated as approval.
- Context is about 210k, and the brief says compact before further work. The main session cannot run /compact itself, so it is waiting for /compact in this terminal. The brief is saved in the session scratchpad (`t42u-t43u-brief.md`). The exact plan and file list will be logged here before any edit.

## 2026-11-07 13:59 +07 — Orca Bro watch (intervened: /compact + resume t42u/t43u)

- Main term_8e0aba64 was **IDLE** after receiving t42u/t43u (~13:52), waiting for orchestrator `/compact` (context ~214k footer; brief saved in scratchpad `t42u-t43u-brief.md`; receipt commit `5f98c3c`). UI draft was `/compact` (not submitted).
- Watch submitted `/compact` → accepted + turn_started (receipt requestId 47e6996d…); compact completed ("Compacted"); draft cleared.
- Agent sat at empty prompt after compact (did not auto-continue). Watch sent resume nudge pointing at scratchpad brief + 13:16 log order (Impeccable init → plan log → critiques A/B → Mobile/Desktop mode → evidence). Receipt requestId b711af1d… accepted + turn_started.
- gallery-mvp HEAD still `cf41ed1` local pending this work; :3140 200. Secondary #14–#18/#26 idle left alone. No merge/push/deploy. No WakeParent (work advancing; no new Parin decision).

## 2026-11-07 14:02 — Main (t42u/t43u resumed): Impeccable init done, critiques running, device-mode plan

- **Impeccable init**: `context.mjs --target gallery` reported NO_PRODUCT_MD (projectRoot gallery-mvp, productPath/designPath null; UPDATE_AVAILABLE 3.8.0→4.8.0, not updated). Wrote `gallery-mvp/PRODUCT.md` (register product) from CONTEXT.md, GLOSSARY.md, gallery/design.md, README, ADRs and the owner brief; no invented research or references. Re-run of context.mjs now prints it. Existing `gallery/design.md` stays the visual system (not overwritten, no duplicate DESIGN.md); live-mode config skipped (not needed for this task).
- **Critique**: Assessment A (design review) and Assessment B (detector + injected browser overlay) running as two isolated sub-agents, read-only, standalone headless Playwright. A is read before B in synthesis.
- **Plan (gallery-mvp, owner: main)**, one logical commit each:
  1. Mode model — `lib/browse-context.ts` (Device always set, `device` URL param, mobile default = no param, desktop = `?device=desktop`; every href builder carries it), `lib/page-groups.ts`, `lib/flavor-previews.ts` (per-device preview + counts), `lib/home-sample.ts` (per-device). Lists ask the query service with `viewport`, same limits as now (type sample ≤ public cap 12, product teaser 6, home 12), so the public cap still holds per request; images, watermark, blur and the image route are untouched.
  2. Switch — new `components/device-switch.tsx` (two links in a labelled nav, aria-current, 44px, visible focus), placed in the site header on every page; header links (`site-header`, `nav-link`, `site-search`) carry the mode. On a Screen, switching goes to the same page's other-device Screen when one exists, else that mode's list.
  3. Pages — `app/page.tsx`, `app/flavors/page.tsx` + `components/flavor-finder.tsx`, `app/flavors/[id]/page.tsx` (Device filter and its "All" removed; Product filter stays), `app/products/[id]/page.tsx`, `app/screens/[id]/page.tsx`; `components/screen-grid.tsx`, `flavor-card.tsx`, `screen-card.tsx` single-device grids. Truthful empty state per mode with a switch link and the other mode's count.
  4. CSS in `app/globals.css` + `gallery/design.md` amended (mode switch, per-mode grids, header density at 320/375).
  5. Critique-driven fixes, prioritised after synthesis (logged before editing).
  6. QA — `qa/browse-flow.mjs` updated for modes (URL persistence, Back, scoped counts/prev-next, empty state, switch keyboard/focus) + existing rapid key/pointer, motion, image audit, 404, tests, build; evidence in `gallery/qa/device-modes-impeccable/` (before/ after/, 320/390/768/1440, both modes, key routes, above/below fold, empty states).
- Untouched: uncommitted watch notes in this log, `browse-flow/` and `parent-review-1246.zip` (not committed). No merge/push/deploy.

## 2026-11-07 14:25 — Main: Impeccable critique synthesised (A then B), fix list before editing

- Method: dual-agent, isolated (A design review 26/40 "Acceptable", AI-slop pass; B detector CLI `detect.mjs --json app components` exit 0, 0 findings; injected `detect.js` overlay on 5 pages × 390/1440: only `flat-type-hierarchy` at phone widths, 13→25px ratio 1.9 < 2.0). Agreement: no slop tells. B's one rule was not flagged by A, and the product register asks for a tight scale, so it is recorded and not changed.
- Fix list for gallery-mvp (P = critique severity), files as in the 14:02 plan:
  1. P1 mixed devices: the device mode (in progress) — Device chips and "All" removed, one device per list/counter/preview, Screen page switches to the same page on the other device.
  2. P1 phone chrome (no capture in the first 568px at 320; ~57% chrome at 390): compact header (`site-header`, `globals.css`), Product filter as one scrolling row, Device row gone. Target: first capture above y≈300 at 390.
  3. P1 contradictory counts: page lead says shown vs in-library on the device; card says "N of M sections shown"; the Screen page's sections strip heading matches the facts ("5 of 6"). Files `app/flavors/[id]/page.tsx`, `app/products/[id]/page.tsx`, `components/screen-card.tsx`, `app/screens/[id]/page.tsx`.
  4. P2 Previous/Next floods history: steps replace the history entry so Back returns to the list (`components/screen-steps.tsx`); rapid key/pointer suite re-run.
  5. Deferred (reported, not done): grouping /flavors by job (needs a taxonomy decision, not invented here), preview recrops beyond the existing hand-picked set, compare view, Thai-pattern coverage (data), sample-scope wording, full-size counter.

## 2026-11-07 14:11 +07 — Orca Bro watch (quiet/progressing)

- Main term_8e0aba64 **RUNNING** (~13m Prototyping) on t42u/t43u: Impeccable PRODUCT.md + dual critique synthesised (14:25); compact phone header / device-mode wiring; browse-flow rebuild+QA in flight; before shots saved (4 widths × 6 routes).
- Context footer ~254k dump-zone — **not** compacting mid-turn; will compact when idle/asks (>200k rule). No duplicate prompt/worker.
- gallery worktree active under orca/workspaces/thai-ui-library/gallery-mvp; :3140 assumed live. Secondary terminals idle left alone. No merge/push/deploy. No WakeParent.

## 2026-11-07 14:35 — Main: device mode + critique fixes committed on gallery-mvp (local), awaiting parent review

- Commits (gallery-mvp, local, not pushed): `8d12a67` PRODUCT.md + critique snapshot · `e055479` card section wording · `00fe4d1` steps replace history · `d6a8062` one device at a time, Mobile default (switch, URL mode through every route, scoped lists/counts/previews/pager, empty states, phone header + one-row filter, 2-up Mobile cards at 320) · `b2322e6` QA for modes · `62a39d3` evidence.
- Data rule: each mode asks the query service with `viewport`; every request stays under its existing limit (type sample ≤ 12 public cap, product teaser 6, home 12). Filtering the old mixed teaser would have left 4 products with no Desktop Screens. Images, 720px desktop, watermark, face blur and the image route unchanged. Flagged for parent review as a judgement call.
- Results on the final build: browse-flow 201/201 ×3 (Mobile at 390, Desktop at 1440: default mode, keyboard switch + focus ring, URL persistence via header/search/cards/pager/Back/product link, scoped counts = pager total, product filter, empty state + switch, switch on a Screen → same page on the other device, Back, rapid key/pointer, zoom, real 404s, full-res closed); motion 18/18 (normal, reduced, slow4x videos); image audit 214 requests all public, 0 hash mismatches; rapid-steps keys/rrl/clicks 8/8 each; tsc ok; build ok; node tests 22/22; pytest 6/6. Gate proof: "Back after steps returns to the list" FAILED with router.push and PASSED with replace; switch and edited-context checks failed first on real bugs (redirect wait, raw params copied into switch links), then fixed.
- Evidence: `gallery/qa/device-modes-impeccable/` — before/ (cf41ed1, 4 widths × 6 routes), after/mobile + after/desktop (320/390/768/1440, viewport + full-page incl. below-the-fold decoded, empty states, 404, rail-swiped), browse-flow/ screenshots + log, motion videos + results, image-audit.json, critique.md. Snapshot `.impeccable/critique/2026-11-07T07-23-29Z__gallery.md`.
- Deferred: /flavors grouping by job (taxonomy decision), more preview recrops, compare view, Thai-pattern coverage (data), sample-scope wording, counter in full-size, `flat-type-hierarchy` at phones (accepted for product register). Evidence folder is ~101 MB committed.
- Independent code review sub-agent running; **parent independent review requested** before calling it great. `browse-flow/`, `parent-review-1246.zip` and the worktree's watch-note edit left uncommitted.

## 2026-11-07 14:45 — Main: independent code review done, one low item fixed

- Code-review sub-agent on cf41ed1..62a39d3: ship, no real bugs. Low item: an older Desktop Screen link with no device param showed Mobile as current in the header. Fixed: redirect to the same Screen with `?device=desktop` (curl: 307 → explicit; mobile Screens 200; `/screens/nope` still 404). New browse-flow check for direct entry (not watched failing separately; the old build returned 200 with no device, which this check rejects).
- Final: browse-flow 203/203, motion 18/18. Commits on gallery-mvp now through the evidence refresh after the redirect fix. Parent independent review still requested before calling it great.
## 2026-11-07 14:28 +07 — Orca Bro watch (delivery → parent: t42u/t43u device-mode settle)

- Main term_8e0aba64 IDLE/done ~14:25 after t42u/t43u; gallery-mvp HEAD 53a8450 local. Evidence in gallery/qa/device-modes-impeccable/. Context 293k → compacting. WakeParent for independent review. No merge/push/deploy.

## 2026-11-07 15:05 +07 — Main: discovery IA plan (t43u judgment + t37u findings), before edits

- Parent review of 53a8450 received: modes separate correctly; keep per-device query semantics (no owner question). Owner: this main session, gallery-mvp worktree only, no other editing worker.
- Read Impeccable shape/layout/distill/product refs, PRODUCT.md, design.md, current UI. Measured at 390: home first preview y=372, /flavors first card y=327, /flavors 6946px tall (39 Mobile types, one flat wall), two search boxes stacked on /flavors.
- Shape (from the delegated brief, no questionnaire): primary path mode → task → page type → product → Screen. Restrained, product register, existing tokens.
- Task groups are presentation-only, derived from the existing page-type ids/names (no corpus, schema or label change), in a new `gallery/lib/page-type-groups.ts`: Whole pages (home/about/article/product marketing/error) · Funds and markets (fund-*, NAV, returns, fees, savings, market, stock) · News and media (news/event/video/fund talk/content cards/awards) · Banners and promotions (promo, app promo/showcase, feature icons, membership, signup, testimonial, product cards, royal memorial) · Menus and guides (quick menu, online services, product category tiles, how-to) · Company and documents (history, team, legal, downloads). Any id not listed falls into "Other page types" so nothing disappears; capture problems keep their own section.
- Files: `lib/page-type-groups.ts` (new) + node test; `app/flavors/page.tsx` + `components/flavor-finder.tsx` (grouped sections with per-mode counts, one-row jump links, finder label/status tightened, search keeps working across all groups); `app/page.tsx` (intro tightened; task tiles with a real preview, counts and the page types inside → `/flavors#group`; "A page from each product" rail dropped as a duplicate of Products; Products list kept; All page types link kept); `components/site-search.tsx` (hidden on /flavors where the finder is the search); `components/filter-scroll.tsx` (new, keeps the selected Product in view) + `globals.css` (end-of-row fade cue sized to the row's end padding, group/tile styles, phone spacing); `app/flavors/[id]/page.tsx`, `app/products/[id]/page.tsx` only to mount the filter helper; `design.md`; QA scripts; evidence under `gallery/qa/device-modes-impeccable/discovery-final/` (baseline evidence not overwritten).
- Unchanged: query service/caps/access, images, 720px desktop, watermark, face blur, image route, 404s, motion/morph/zoom, reduced motion.
- Then: fresh isolated critique (A design review first, then B detector), critique.md POST-FIX section next to the 26/40 baseline, full QA, local commits, report remaining issues.

## 2026-11-07 15:55 +07 — Main: discovery by task done on gallery-mvp (local), parent review requested

- Commits (gallery-mvp, local, not pushed) 16bed31..e4546fc: page types gathered by task on home and /flavors (presentation-only groups from existing ids, `lib/page-type-groups.ts`, unlisted → Other) · scrolling filter rows: end fade, focused/chosen option scrolled into view, 44px options · QA · design.md · leads say ", from N pages" · narrow-screen wrapping, 404 spacing, 768 header search row · viewport shot script · evidence + post-fix critique.
- Header search was already hidden on /flavors (plan line about it was a no-op).
- Critique: fresh isolated A (26/40 "Good", slop pass; P1 units Screens vs page cards) finished before B. B: CLI 0 findings; overlay flat-type-hierarchy (accepted), single-font (accepted), cramped-padding (false positive, 44px flex-centred links), gradient-text/theater (detector self-match, absent before injection). A's chip-clipping P2 was a mid-scroll 0ms measurement (settles 203–359 by 150ms). Fixed: P1 units (lead), P3 polish. Open: per-device labels for one page (data), pager semantics, subtle fade, task-group mix, /flavors first card 360px at 390 (was 327) for the task row.
- Results: browse-flow 220/220; motion 18/18; image audit 166 requests all public, 0 mismatches; rapid keys/rrl/clicks 8/8; node 21/21 (earlier "22/22" was a miscount; the suite has 21); pytest 6/6; group tests 3/3; tsc + build ok; 404s real; legacy Desktop link 307 → explicit. Gate proofs: Tab-to-last-product failed before RowFocus; chosen-product check failed with helper disabled.
- Evidence: gallery/qa/device-modes-impeccable/discovery-final/ (~32MB; baseline evidence untouched). Image policy unchanged. Parent independent review requested.

## 2026-11-07 15:16 +07 — Orca Bro watch (intervened: /compact + discovery delivery → parent)

- Main term_8e0aba64 was **IDLE** after discovery-by-task delivery (~15:03); gallery-mvp HEAD `e4546fc`; evidence `gallery/qa/device-modes-impeccable/discovery-final/` (mobile 51 + desktop 50 + browse-flow 33 + motion/webm + critique post-fix). browse-flow 220/220, motion 18/18, image audit 166 public/0 mismatch, rapid 8/8×3, node 21/21, pytest 6/6, groups 3/3, tsc+build ok. Self-critique still 26/40 Good (not calling great).
- Context **251k actual** dump-zone. Leftover automation draft `continue, don't wait idle` replaced (Parin prior auth to clear non-owner drafts). First submit became `/compact/compact` (ordinary msg); second submit `/compact` alone → **Compacted** (footer may stay stale at 251k). Agent idle at ❯, draft empty, state done.
- Secondary #14–#18/#26 idle left alone. No merge/push/deploy. No new UI steering this cycle (evidence frozen for parent independent review before polish).
- WakeParent: discovery-IA delivery + evidence path for independent review → Parin in this Grok Bot chat.

## 2026-11-07 16:20 +07 — Data service: ownership and file plan (data-service worktree)

- Owner: this backend agent, worktree `data-service`, branch `Parinno/data-service` (from main 19d8ea4). Not touched: gallery-mvp worktree and gallery/ files (Parin), collector-launchd worker files/launchd/routines, ticket-14..26 checkouts, shared `thai_ui` DB (read-only checks only).
- Found: the gallery reads a file store (`PUBLISHED_STORE`: `library.json` + `images/{full,public}/<sha256>.jpg`) through gallery-mvp `src/library-query.mjs`, not Postgres. Collector output is `captures/<date>/results.json {sites, results}` + `shots/<site>__<kind>__<viewport>.jpg`. Local Postgres `thai-ui-library-db-1` (:54329) healthy, `thai_ui` has 525 Products. No Neon/R2 config, CLI or env on this Mac → hosted path is a blocker (no signup/provisioning).
- Plan: capture dir → `ingest` (Postgres rows, raw shot copied to private storage, blur `pending`) → `blur` (gallery-mvp `publisher` YuNet + 720px watermark code, pinned by `git archive`, unmodified) → `publish` (merge servable Versions into the store's `library.json`, atomically, existing entries untouched, blocklist applied).
- Files: `db/schema.sql` (additive columns + partial unique index), `src/capture-ingest.mjs`, `src/library-publish.mjs`, `scripts/data-service.mjs`, `scripts/blur_worker.py`, tests under `tests/`, `docs/agents/data-service-handoff.md`. Tests and smoke use own DB names (`thai_ui_test_ds_*`, `thai_ui_ds_smoke_*`) and scratch folders.

## 2026-11-07 17:00 +07 — Data service: local path working, hosted blocked

- Commits (local): `4c08ac5` ingest/blur/publish, `9c4c888` tests, plus handoff doc. Report: `docs/agents/data-service-handoff.md`.
- Smoke on real dry-run collector output (finnomena + sec.or.th), isolated DB `thai_ui_ds_smoke_1107`, scratch store: 27 Versions ingested, re-ingest adds 0, publish before blur lists 0, blur 27 done / 46 faces, publish 177 kept + 27 new, gallery-mvp `library-query.mjs` returns them at public access (cap 12, 720 px public image, full key refused), sec.or.th 0. Kill -9 mid-ingest: 0 half-recorded shots, resume completes.
- Tests: data-service 6/6 (gates proven by breaking them: 4 fail), existing run/storage 5/5.
- Not done, needs Parin: apply schema to `thai_ui` + first real `run` into the live store; Neon/R2 not configured (no account/config on this Mac) → no hosted integration.

## 2026-11-07 17:10 +07 — Data service: local activation live (owner-authorized t55u)

- Input: collector launchd acceptance run (release def3a15170ee, 3 runs, finnomena/set.or.th/settrade, 15:42–15:58), read-only. dry-run-20261106 not reingested.
- Backups first (pg_dump of thai_ui, library.json, file lists) under ~/thai-ui-library-data/backups/data-service-20261107T*/.
- Additive schema applied to thai_ui. Ingest 47 Versions (2 shots skipped, byte-identical to sample source); second ingest 0. Publish while pending 0. Blur 47 done / 71 faces. Found 11 tiles identical to sample tiles → new publish rule (778f7ed), republished: library.json 213 = 177 sample (identical) + 36 new; 72 image files added, none removed.
- Query check via gallery-mvp library-query (separate process): 36 public, cap 12, 720 px, full keys refused, 0 key overlap. Deny check read-only on live rows.
- Not done: gallery on :3140 still caches the old library (new URLs 404) → Parin restart needed; no post-collector automation; Neon/R2 still blocked on approval.

## 2026-11-07 17:10 +07 — Data service: after-collector automation live (owner t55u)

- `scripts/after-collector.mjs` + `src/after-collector.mjs` (34f4be1, a4b89d9): reads collector run records/lock read-only, waits while the collector holds its lock, runs `data-service run` per finished capture folder with the run's own blocklist/quarantine added, status file + backoff retry (10→60 min, gave_up after 8), own O_EXCL lock.
- Tests 8/8 (gates proven by breaking them), existing 13/13. Real-data tick on live DB vs acceptance runs: 0 new Versions, library.json unchanged except generatedAt.
- LaunchAgent `com.parin.thai-ui-library.data-service-after-collector` loaded (every 10 min, pinned copy `tooling/data-service-a4b89d9`); first tick no-op (production collector state appears after its 09:30 run). Collector launchd/pin/state untouched.
- Still needs Parin: gallery restart after each publish (library cached per process) or an mtime reload in `gallery/lib/library.ts`.

## 2026-11-07 17:35 +07 — Backend + MCP readiness (owner t59u), plan

- Verified: no MCP server, MCP config or MCP SDK on any local branch/worktree (git grep over main 19d8ea4, gallery-mvp e4546fc, data-service 72427e9, collector-launchd d352ef3, tickets). #24 (open) asks for it; query module `src/library-query.mjs` exists only on gallery-mvp e4546fc.
- Owner: this data-service agent, files only in this worktree: `src/mcp-server.mjs`, `scripts/mcp-server.mjs`, `scripts/mcp-smoke.mjs`, `tests/mcp-server.test.mjs`, `package.json`/lock (+ `@modelcontextprotocol/sdk@1.32.2`, `zod`), `docs/agents/backend-mcp-readiness.md`, an ADR draft for MCP access.
- Query module reused unmodified via a pinned `git archive e4546fc src/library-query.mjs` (same pattern as the publisher pin); gallery-mvp worktree not edited.
- Transport stdio only, spawned per client, no port, no registration in any client config. Access fixed server-side to `public`.
- Not touched: gallery :3140, frontend, collector + after-collector jobs, live DB/store (read-only use).

## 2026-11-07 17:45 +07 — Backend + MCP readiness: local MCP works (owner t59u)

- Verified first: no MCP server/config/SDK on any local branch; #24 open. Built `src/mcp-server.mjs` + `scripts/mcp-server.mjs` (SDK v2 2.4.0, stdio, public access fixed) over gallery-mvp `library-query.mjs` pinned at e4546fc (blob 165f103, unmodified). Commits 3ae6295, 885fc9e.
- Real-client smoke on the live store (read only, store sha unchanged): initialize → notifications/initialized, protocol 2025-11-25, 5 tools; 200 servable of 213 (13 page-chrome), 12 returned at limit 1000, untagged 36; images 720 px, bytes = address; full-res/raw/traversal/file:/access:"member" refused; temp blocklist hides settrade/set.or.th. Tests 9/9 (gates proven by breaking them), other suites 21/21.
- Untouched: gallery :3140, collector + after-collector jobs, DB 59 Versions, store 213. Nothing registered in any client config.
- Needs Parin: client registration (user config), member access (ADR 0005 proposed), hosted (#31), gallery restart. Report: `docs/agents/backend-mcp-readiness.md`.

## 2026-11-07 19:10 +07 — Main: integration of #14–#18, #26, collector-launchd, data-service (Parin: "ลุย")

- Parin approved integrating on a separate branch. New worktree `~/orca/workspaces/thai-ui-library/integration`, branch `Parinno/integration` from main 19d8ea4. Main is not touched; merge to main and push stay Parin's call after the suite passes.
- Order from `docs/agents/integration-review.md`: 0 one test-infra commit (single test-store scheme, one orchestrator helper, Compose `name:`, fixtures gitignore exception) → #26 → #17 → #18 → #14 → #15 → #16 → collector-launchd → data-service. #17's orchestrator is the base; later loop behaviour re-applied by hand, not three-way merged. Full suite after every step; stop and report on a step that can't be made green.
- gallery-mvp stays out until the parent review lands. The 525 Products in dev `thai_ui` are kept; no data deleted. Leftover test databases and the stray Compose containers are left alone (no-delete).
- One editing worker (sub-agent) owns the integration worktree; no other worktree is edited.

## 2026-11-07 20:10 +07 — Main: integration branch done, waiting on Parin

- `Parinno/integration` HEAD `b596741` (local, not pushed, main untouched): --no-ff merges #26 → #17 → #18 → #14 → #15 → #16 → collector-launchd → data-service, plus `de8bbad` (D8: page picker compares the query string). Step 0 was already on main as `008972a`.
- Tests after each step: 5 → 22 → 29 → 32 → 40 → 43 → 53 → 53 → 75/78 (3 skipped: need `PUBLISHER_PYTHON` for real blur). Re-run by main on the final HEAD: 75 pass, 0 fail, 3 skipped.
- D1–D7 were already fixed in the branches; D8 fixed in integration; D9 accepted for v1. #17's orchestrator is the base; report shape `newVersions/unchanged/outcomes/problems/skipped`; config load and `skip` moved into the seed stage; #16's `degraded` progress state became an outcome with reasons.
- Open for Parin: (1) data-service adds nullable columns to `screen_version`; the first `npm test`/`db:up` on this branch applies them to dev `thai_ui` (not yet applied). (2) Merge to main / push. (3) Edge: a resumed run with a different picked-page set keeps old Versions of a dropped page.

## 2026-11-07 21:00 +07 — Main: integration merged to main, pushed, worktrees removed (Parin: "ลุย merge", "เอาขึ้น github")

- `f00ce61` merges `Parinno/integration` into main (clean, no conflicts). Suite on merged main: 78 tests, 75 pass, 0 fail, 3 skipped (need `PUBLISHER_PYTHON`).
- First push to GitHub: `origin/main` on Parinno/thai-ui-library (private, was empty). Checked first: no blob over 5 MB, no secret-shaped strings or env/key files in history.
- Removed through `orca worktree rm` (each clean and fully in main): collector-launchd, data-service, ticket-14/15/16/17/18/26. Orca also deleted their local branches; every commit is in main. Kept: gallery-mvp (parent review pending, uncommitted files) and integration. Stray containers `ticket-15-page-picker-db-1` / `ticket-26-seed-builder-db-1` left running (not asked).
- Deploy not done, waiting on Parin: launchd collector is pinned to `def3a15` and `collector/` is unchanged on main, so it already runs main's collector. The after-collector data service is pinned to `a4b89d9`; moving it to main applies the new nullable `screen_version` columns to dev `thai_ui` (open decision). Hosted deploy (#31: Fly.io/Neon/R2) needs accounts and possible cost.

## 2026-11-07 22:20 +07 — Main: no member tier, watermark removed (Parin: "ไม่มีระบบสมาชิก เอา watermark ออก ให้หมด")

- Decision recorded as ADR 0006. Login/Clerk/#28 dropped; 720 px public size and result caps left as they are (not asked).
- gallery-mvp (local): `9989cca` public variant = blurred tile scaled to ≤720 px, nothing drawn (test watched failing first; pytest 8/8) · `134b45a` `publisher/republish_public.py` · docs/About copy no longer say watermark.
- Store: all 213 public images rebuilt from `images/full/` (blurred) on a scratch copy first (213/213 rewritten, sizes equal, full keys unchanged), then for real. Old library.json kept as `library.json.20261107T150727Z.bak`; old public files left in place (now unserved: old key → 404). Key map in `~/thai-ui-library-data/backups/public-republish-keymap-20261107T220723.json`.
- Dev DB `thai_ui`: 47 `screen_version.image_key_public` rows pointed at the new files in one transaction (47/47 now new). No rows deleted.
- Data service: publisher re-pinned `tooling/publisher-134b45a` (plist backed up in backups/), job reloaded; RunAtLoad fired one tick: no collector state, processed 0, exit 0. Data service code itself still pinned at a4b89d9.
- Gallery :3140 rebuilt and restarted: images served are the new keys; image audit 174 requests, all public, 0 hash mismatches (result in scratch; committed baseline audit restored); /screens/nope 404.
