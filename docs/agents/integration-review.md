# Integration review: #14 #15 #16 #17 #18 #26

2026-11-07, Orca Bro supervision. Nothing has been merged, pushed or deleted. Worker self-reports were treated as unverified; every verdict below comes from the diff against `main` (0afdd96) plus a local test run.

## How this was checked

- **Code review per branch:** a scrutinize-style read of `git diff main...<branch>` against the ticket's ACs and #12. The full notes stay out of the repo.
- **Tests:** each branch was `git archive`d into a scratch folder and linked to its worker's `node_modules`. It was run with `node --test --test-concurrency=1 tests/*.test.mjs` and its own test database (`TEST_DATABASE_NAME=thai_ui_test_review_15`, `TEST_DB_NAME=thai_ui_test_review_16`; the others use per-pid or path-hash names). There was no `npm test`, `db:up`, compose call or worker-checkout write.
- **Conflicts:** `git merge-tree` for every pair of branches, in a scratch clone.

## Verdicts

| Ticket | Tests (isolated) | ACs | Verdict |
|---|---|---|---|
| #14 capture steps | **11/12**. The lazy-load test fails outside the worker checkout (see D1) | 5 met, 1 partly (politeness: only proven within one Product) | fix, then merge |
| #15 page picker | 8/8 | 4/4 met | merge |
| #16 site config | 14/14 | 8/8 met | merge last (blocked by #14 and #15) |
| #17 resumable run | 10/10 | 4/4 met | fix D2 before the monthly job is ever loaded |
| #18 change detector | 8/8 | 3/3 met | merge |
| #26 seed builder | 19/19 | 5 met, 1 partly (spare slots aren't filled in CrUX rank order) | small fix, then merge |
| main (baseline) | 5/5 | n/a | n/a |

## Defects

Ranked. Each one cites the branch file it lives in.

- **D1, #14, blocker for merge.** `tests/fixtures/sites/lazy-image.fixture.test/red.png` was never committed: `.gitignore` `*.png` drops it. The test passes only in the worker's checkout; in a clean export the image 404s, so the pixel is white. Fix: add `!tests/fixtures/**` to `.gitignore` and commit the PNG, or inline it as a `data:` URL. Confirmed by re-running with the file copied in: with `red.png` copied in, the lazy test passes 2/2 in isolation and the full #14 suite passes 12/12.
- **D2, #17, high.** Resume matches an open run by `options` only (`src/store.mjs` `resumeOrStartRun`), and a `--stage` run is never finished. The next monthly job can therefore resume last month's open or crashed run, find everything settled, and exit without capturing. Fix: resume only within the current cycle, or have `scripts/monthly-run.sh` force a fresh run.
- **D3, #17, medium.** There is no lock on the run. A launchd run plus a manual run can share one open run, and one's `deleteRunVersions` removes the other's Versions. Fix: `pg_advisory_lock(run.id)`.
- **D4, #14, major.** `blockText` matches "captcha" or "access denied" anywhere in the title plus the first 3,000 body characters, so a normal page that mentions reCAPTCHA is marked `blocked` and nothing is stored. Fix: match the title, or a near-empty body only.
- **D5, #26, medium.** `src/category-rules.mjs` matches English keywords as substrings (`jav`, `sim`, `bus`, `edu`, `tv`, `slot`, `ufa`), which drops or mislabels real sites. Fix: whole-word or label match.
- **D6, #26, medium.** The probe's blanket `catch → null` means an offline run silently saves seed Products only. Fix: fail when nearly every probe errors.
- **D7, #16, medium.** `clickConsentSelectors` swallows click errors, so a configured selector that never works passes silently. Fix: record it as a `degraded` reason, using #14's outcome shape.
- **D8, #15, medium.** `sameAddress` ignores the query string, and a picker failure falls back to home only (logged as stage `pick`, so it isn't silent).
- **D9, #18, medium, accepted for v1.** Grayscale dHash ignores flat recolours. The threshold of 12/2,048 is tuned on fixtures only; real hero tiles hit 116 bits until #14's overlay hiding lands. Retune on the first two real runs, as #12 says.
- Minor items are left out here (404/410 retried, `--only ""` runs all, leftover temp dirs, dead fixture CSS).

## Shared Postgres and Compose: the inconsistency

Verified on the running Docker:

- **One real server.** `thai-ui-library-db-1` owns `:54329`. Every branch's `DEFAULT_DATABASE_URL` points there.
- **Compose project name = folder name.** `npm test` runs `npm run db:up` → `docker compose up` in each worktree, which created the projects `ticket-15-page-picker` and `ticket-26-seed-builder`. Their containers asked for `:54329`, could not bind it, and sit empty (no `product` table), each with its own `*_pgdata` volume. Their `apply-schema` then hit the main server. This is harmless today. But if the main container is ever down, the first worktree to run `npm test` becomes `:54329` with an empty volume, and the data silently splits. Fix: add a top-level `name: thai-ui-library` to `docker-compose.yml` so every checkout joins one project.
- **Five test-database schemes, two of them unsafe:**
  - #14: hash of the checkout path, never dropped.
  - #15: `TEST_DATABASE_NAME`, falling back to the shared `thai_ui_test`.
  - #16: `TEST_DB_NAME`, also falling back to `thai_ui_test`.
  - #17 and #18: `thai_ui_test_${pid}`, with `close()` dropping it.

  With no env var set, #15 and #16 drop the same shared database that main's tests use, so concurrent runs kill each other.
- **Leftovers on `:54329`:** `thai_ui_test`, `thai_ui_test_16`, `thai_ui_test_t15`, `thai_ui_test_804b711a`, plus this review's `thai_ui_test_review_15`, `thai_ui_test_review_16` and `thai_ui_test_b226a8ae` (#14 export). Not dropped (no-delete rule).
- **The dev database `thai_ui` holds 525 Products (20 with `source='seed'`).** #26's real seed run wrote them, not test data. Decide whether to keep them as the dev seed or rebuild after D5.

## Merge order

| # | Branch | Why here |
|---|---|---|
| 0 | One test-infra commit on main | `test-store.mjs` = `process.env.TEST_DATABASE_NAME \|\| \`thai_ui_test_${process.pid}\``, with `close()` dropping only its own database and never falling back to `thai_ui_test`. One helper, `tests/support/orchestrator.mjs` (#17's args-array CLI plus #14's `screensOf` and `lastRunReport`, 300 s timeout). Compose `name:`. `.gitignore` exception for fixtures. Every branch then drops its own `test-store.mjs` edit. |
| 1 | #26 | Independent: it conflicts only on `orchestration-log.md` (keep both sections). It adds `saveSeedProduct` to `store.mjs` additively. Fix D5 and D6 first. |
| 2 | #17 | It defines the orchestrator skeleton the rest plug into: `STAGES`, `STAGE_STEPS`, `runPipeline`, `resumeOrStartRun`. Fix D2 (D3 can follow). |
| 3 | #18 | The detector goes inside `STAGE_STEPS.capture`'s tile loop, replacing #17's `storage.put` + `addScreenVersion`. Keep #18's `store.mjs` split alongside #17's `resumeOrStartRun`, `saveReport` and `deleteRunVersions`. Add `newVersions` and `unchanged` to #17's initial report, or they become NaN on resume. |
| 4 | #14 | `capturePage` now returns `{outcome, reasons[], …}`; `captureWithRetry` lives in `STAGE_STEPS.capture`. Rename the report's `failures` to `outcomes` + `problems` there. Fix D1 and D4. |
| 5 | #15 | `pickPages` runs inside `STAGE_STEPS.capture`, before the URL loop (or becomes its own `pick` stage in `STAGES`). Keep `export settle` in #14's rewritten capturer. |
| 6 | #16 | `pagesToCapture(product, config)` = `config.extraUrls ?? pickPages(...)`, with `startUrl` replacing home. Its `overrides` feed #14's consent pass (configured selectors first) and hide-fixed (configured selectors plus #14's 50% rule). Its `config` and `skipped` progress become #17 stage outcomes. |

**Conflict resolution rule:** take #17's orchestrator and `test-store.mjs` shape as the base, and re-apply each later branch's behavior into it by hand. Don't three-way merge the loop bodies; all five rewrote the same loop. Re-run the full suite after each step. `orchestration-log.md` conflicts are append-only: keep both sides.

## Orca Bro defaults for open worker decisions

Decided for Parin, not asked.

- **#26:** `Other` gets no spare slots. Keep the override pass that drops junk before the stratified fill.
- **#14:** "consent not cleared" means the banner is still visible after the click pass; hide-fixed may then cover leftovers. Keep this unless tests show it does worse.
- **#15:** "at most 3 Pages" is per run. Later runs may replace the page set, which is fine for v1. Old `page` rows are not pruned yet.
- **#16:** `hideFixed` is a list of selectors, not a boolean.
- **#17:** keep cutting inside the stage machine as implemented. The launchd plist is a file only and is not loaded.

## Daily capture (dry-run-20261106)

**Did it finish? Yes.**
- `~/thai-ui-library-data/captures/dry-run.log` runs from `limit=10 sites=10` to `done 63`, 23:11–23:28 (about 17.5 minutes for 10 sites, so 50 sites ≈ 90 minutes).
- `dry-run-20261106/results.json` holds 63 records and 114 JPEGs (75 MB); 53 are ok.
- `sec.or.th` returned 403 on every try, and the 403 pages were saved anyway.
- No summary was written: `analyze-capture.mjs` reads only `scripts/results.json`.

**What holds:**
- No paid API or Batch API. The only network calls are Playwright loads and `robots.txt`.
- Binaries stay off git (`*.jpg`/`*.png` ignored; output is under `~/thai-ui-library-data`).
- The blocklist is honoured (domain + subdomains), but it is empty.
- Output folders are Bangkok-dated.

**Gaps before the 09:30 routine is safe:**
1. **The queue never advances.** There is no cursor or consumed-state file, so every run takes the first `LIMIT` lines. `queue.jsonl` has 20 hosts, so every run recaptures the same 20.
2. **No hard cap.** `LIMIT` defaults to 50, but the env var can raise it without an upper bound.
3. **No disk guard, quota stop or quarantine** in code, though the runbook promises them. Free disk is about 196 GiB.
4. **A crash or same-day re-run** overwrites `results.json` and restarts from site 1. There is no lock.
5. **Blocked or empty pages are saved** as if they were good.
6. **The output format diverges from the real pipeline:** whole-page JPEGs vs `page-capturer` tiles in Postgres. The capture code is copied and will drift after #14 and #15.
7. **Routine state is unclear.** `daily-capture.md` says paused, but the log says Parin enabled it. The definitions aren't on disk (Grok Bot side), so the command it runs is unverified.
8. **The stealth retry** (`navigator.webdriver` masked) needs a check against `docs/research/screenshot-legality.md`.

**Not production-ready.** The minimum before an unattended 09:30 run:
- a consumed-hosts state file, advanced only after a site succeeds;
- a hard cap of 50;
- a free-disk stop;
- a lock;
- a seed queue longer than 20 hosts (#26 output, after D5).
