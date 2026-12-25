# Data service handoff

> **2026-11-14.** `published-sample` is no longer the copy readers use. `PUBLISHED_STORE` is the staging directory the publisher writes before upload. The gallery, the MCP server, `storeHas` and the icon step read Backblaze B2 `published/`. See `SPEC.md` and ADR 0010. The sections below are the 2026-11-07 handoff and still describe the old local folder.

> **2026-12-20.** `scripts/capture-batch.mjs`, named below, is removed: it opened pages without honouring `robots.txt` and retried blocked ones with stealth. Scheduled or by hand, capture is `collector/collect.mjs`. Its `ONLY` re-run and stealth retry are gone with it.



2026-11-07. Branch `Parinno/data-service` (from main `19d8ea4`), local commits only. Nothing merged, pushed, deployed or signed up.

## Face blur removed (2026-11-07, Parin's decision, ADR 0004)

The `blur` step no longer detects or blurs faces. New Screens are published as captured. Everything else it did stays: tile cutting, the full image, the 720 px public variant, content-addressed keys, the store layout.

- `scripts/blur_worker.py` now needs only Pillow. It uses the pinned publisher's `screen_cutter`, `public_variant` and `published_store`, and no longer imports `face_blur` or `blurred_version`, so OpenCV, the YuNet model and `YUNET_MODEL_DIR` are not needed. The publisher package itself is not edited.
- `library.json` is unchanged: a Version still ends `blurState: "done"` when both images are written, and `facesBlurred` is always `0` for new Versions. **Follow-up, not done here:** rename `blurState` / `facesBlurred` (and the `blur_state`, `faces_blurred` columns), once the gallery contract change another agent is making has landed.
- Screens published before this change keep their blurred images. Nothing is re-published.
- Deploy: re-pin the data service, then reload the LaunchAgent (steps in the branch report; the running job keeps the old code until then).
- Still says blurred, left for the contract owner: the MCP server's `instructions` and `get_screen_image` description in `src/mcp-server.mjs`, and the older sections below.

The rest of this file describes the data service as built on 2026-11-07 with face blur; read "blur" below as "publish images".

## Product icons (contract addition for `library.json`)

Every Product in `library.json` has an icon field. `gallery-contract.md` lives on the gallery branches, so this is the text to merge into its "library.json" section:

```jsonc
{ "id": "bblam.co.th", "name": "BBLAM", "domain": "bblam.co.th", "category": "finance-investment",
  "iconKey": "images/icons/<sha256>.png",   // or null when no icon was found
  "iconWidth": 256, "iconHeight": 256 }     // present only when iconKey is not null
```

- The file sits in the published store at `iconKey` and is uploaded to B2 with the other images (`image/png`, immutable cache). `<sha256>` is the hash of the file's own bytes.
- `iconKey` may be `png`, `jpg`, `webp`, `svg` or `ico` in the contract, but the data service writes only PNG: raster icons are normalized to at most 256x256 with transparency kept, and SVG is rasterized (never published as is).
- `iconKey: null` means no icon. The gallery shows its own placeholder.
- `node scripts/data-service.mjs icons [--refresh]` fetches the icons: home page `<head>` (apple-touch-icon, then `<link rel=icon>`, then the web manifest, then `/favicon.ico`), robots.txt honoured, the collector's user agent, 15 s timeout, 1 s between requests. An icon of 128 px or more (or an SVG) is taken at once; otherwise the largest found is kept. It covers Products in `library.json` and Products with servable Versions, minus the blocklist. It also runs inside `run`, before `publish`, so the after-collector flow gets it once it is re-pinned.
- Results live in the `product_icon` table (new, additive in `db/schema.sql`). A Product with no usable icon gets a `failure` (`blocked`, `none-found`, `unreachable` and why), is listed in the report's `icons.failed`, and is tried again on the next run. It never fails the run.

## Where it stands

| Path | State |
|---|---|
| Local: capture folder → Postgres → images → published store → gallery query | **Works.** Smoke-tested on real collector output with an isolated DB and scratch store (evidence below) |
| Local wiring on the dev DB `thai_ui` and the live store `~/thai-ui-library-data/published-sample` | **Live since 2026-11-07 ~16:55 +07** (owner-authorized). 36 new Screens from a real collector launchd run are published next to the 177 unchanged sample Screens. See "Live activation" |
| After-collector automation | **Live since 2026-11-07 17:03 +07.** LaunchAgent `com.parin.thai-ui-library.data-service-after-collector` ticks every 10 min and runs ingest → blur → publish for each finished collector run, with lock, status and retry. No hand-run needed. See "After-collector automation" |
| Local MCP server (stdio, public access) | **Works since 2026-11-07 17:40 +07** over the same published store; a real client smoke passed. Not registered in any client. See `docs/agents/backend-mcp-readiness.md` |
| Running gallery on :3140 | **Still shows the old 177.** It caches `library.json` per process (started 14:51); new URLs 404 until Parin restarts it. Not restarted |
| Hosted (Neon + R2, ADR 0001) | **Blocked: not configured.** There's no Neon or R2 account config, CLI, or env var on this Mac. See "Hosted blocker" |
| Frontend | **No code change needed** for new Screens to appear. Two small adoption points are listed under "For the gallery" |

## Architecture

```
collector (launchd, other worker)          data service (this branch)                          gallery (Parin)
captures/<date>/results.json  ─ ingest ─▶  Postgres: product/page/screen/screen_version        reads PUBLISHED_STORE
captures/<date>/shots/*.jpg                 blur_state 'pending', raw shot → STORAGE_DIR/raw/   via src/library-query.mjs
                                 ─ blur ──▶ publisher cutting + 720 px public variant, no face detection
                                            → PUBLISHED_STORE/images/{full,public}/<sha256>.webp
                                            blur_state 'done' | 'failed' | stays 'pending'
                                 ─ publish ▶ PUBLISHED_STORE/library.json (atomic rename)  ───▶ isServable, public cap 12
```

- `scripts/data-service.mjs ingest|blur|publish|run`: the CLI. It holds one Postgres advisory lock, so two data-service commands never run at once (exit 4).
- `src/capture-ingest.mjs`: picks usable shots and records them. Each shot is one transaction.
- `src/blur-pending.mjs` + `scripts/blur_worker.py`: run the `publisher` package's cutting, public variant and WebP store (no face detection since 2026-11-07). `PUBLISHER_DIR` defaults to this checkout; a pinned job points it at a `git archive <sha> publisher` of the same commit as its data service.
- `src/library-publish.mjs`: builds `library.json` from Versions where blur is `done` and both blurred files exist in the store.
- `db/schema.sql`: additive only (`ADD COLUMN IF NOT EXISTS`) plus a partial unique index on `capture_id`. Existing rows are untouched.

### Configured resources (redacted)

| Resource | What | Status |
|---|---|---|
| Postgres | Docker `thai-ui-library-db-1`, `localhost:54329`, pgvector pg17, dev DB `thai_ui` (525 Products, 12 Versions, 2 Runs) | healthy; read-only checks only. Credentials are the compose dev defaults in `docker-compose.yml` |
| Private storage | `STORAGE_DIR` (default `~/thai-ui-library-data/storage`); raw shots are kept at `raw/<sha256>.jpg` | local only, never served |
| Published store | `PUBLISHED_STORE`; the gallery's default is `~/thai-ui-library-data/published-sample` (177 sample Screens) | not written by this branch |
| Python | gallery-mvp `.venv` (pillow 13.0.0; opencv and the YuNet model are no longer needed) | present (machine-specific) |
| Neon / R2 | none | see blocker |

## Collector contract (input)

Checked against `scripts/capture-batch.mjs` and the collector worker's `collector/collect.mjs` and `page-capture.mjs` (read-only). Both write the same shape.

- `<capture folder>/results.json` = `{ sites: [...], results: [...] }`, written atomically.
  - `sites[]`: `site`, `home`, `mainBlocked`, optional `stealthBlocked` and `hardFail`.
  - `results[]`: one record per page and viewport: `site`, `url`, `finalUrl`, `viewport` (`desktop` | `mobile`; older folders also hold `probe-default`, which is skipped), `pageKind` (`home`, `fund`, `product`, `pricing`, `account`, `faq`, `contact`, `news`, `article`, `about`, `careers`, `promotions`; the data service treats it as free text), `status`, `title`, `lang`, `textLen`, `blockText`, `error`, `shot` (`ok` | `clipped` | `duplicate` | `blank` | `error: …`). Only `ok` and `clipped` are ingested.
- `<capture folder>/shots/<site>__<pageKind>__<viewport>.jpg` is the full-page shot. `__noscroll` and `__probe` files in older folders are ignored.
- Device profiles: desktop 1440 CSS px at 1x, mobile 390 at 2x. A desktop shot can be wider than 1440 when the page overflows (finnomena: 1472).

What ingest skips, and why (each skip is listed in the report):

| Reason | Rule |
|---|---|
| `page blocked` | the collector's own `isBlocked`: error, HTTP ≥ 400, block text, or `textLen` < 200 |
| `site failed` | `hardFail`, or the desktop home blocked with no successful retry; every page of that site is skipped |
| `blocklisted` / `quarantined` | host or parent domain listed in `BLOCKLIST` / `QUARANTINE` files |
| `no shot` / `shot file missing` | `shot` is not `ok`/`clipped`, or the file is gone |

When several records name the same file (a same-day `ONLY` re-run, or a stealth retry), the last record wins.

## Output contract (to the gallery)

Same `library.json` shape as gallery-mvp `docs/agents/gallery-contract.md`, with these additions (which `library-query.mjs` ignores):

- New Screens carry `"publishedBy": "data-service"`. Their id is `<domain>__<pageKind>-<sha256(url)[:8]>__<viewport>__t<tile>`, so it never collides with sample ids.
- Their Versions carry `captureId` (`<capture folder>/<shot file>#t<tile>`), `facesBlurred`, `width`, `height` (the blurred full tile) and `blurState: "done"`. Pending and failed Versions are never listed at all.
- Flavor: `untagged` (`{ id: "untagged", name: "untagged", nameTh: null }`). The $0 plan has no tagger. The query service derives eligible page types from page jobs at read time; see `gallery-contract.md`.
- Entries without `publishedBy` (the sample) are copied through as they are. A blocklisted domain's Screens and Product are removed. `sample` and `sampleNote` are kept from the existing file.
- Each publish rebuilds every `data-service` entry from Postgres. A Version that stops being servable (blocklisted, or reset) drops out on the next publish.

Postgres provenance per Version (`screen_version.capture` jsonb): folder, file, site, pageKind, url, finalUrl, title, lang, HTTP status, shot result, viewport, device (`cssWidth`, `deviceScaleFactor`, `imageWidth`, `imageHeight`), capturedAt (shot file time), raw key, tile (`top`, `height`, `count`).

## Safety: migration, backfill, idempotency

- **Schema** is additive and safe to re-apply. Nothing is dropped, renamed or backfilled. Old rows keep `capture_id` NULL, and the data service ignores them.
- **Idempotent ingest:** `capture_id` includes the shot's sha256 prefix, so re-ingesting the same folder adds nothing. A same-day re-capture with new bytes becomes a new Version.
- **Interrupted ingest:** one transaction per shot. A killed run leaves only whole shots, and the next run fills in the rest.
- **Not served before done:** `library.json` lists only `done` Versions whose blurred files already exist in the store, and it is replaced by rename after fsync.
- **Images:** a tile that cannot be cut marks the Version `failed`, which is never public. A store write error leaves it `pending`, and the next `blur` retries it.
- **Not touched:** existing corpus and images, the 720 px public width, the watermark, YuNet settings, public cap, `isServable`, the collector's files, lock, launchd and routines.

## Wire it locally (done once, 2026-11-07; repeat on a new machine)

Once per machine:

```bash
cd <this checkout> && npm ci
node db/apply-schema.mjs              # additive columns on the dev DB thai_ui (DATABASE_URL unset = compose DB)
```

After each collector run (manually or as a step after the collector; this branch adds no schedule):

```bash
PUBLISHED_STORE=~/thai-ui-library-data/published-sample \
PUBLISHER_PYTHON=<python with pillow> \
  node scripts/data-service.mjs run ~/thai-ui-library-data/captures/<YYYY-MM-DD>
```

Env names: `DATABASE_URL`, `STORAGE_DIR`, `PUBLISHED_STORE` (required for blur, publish and run), `PUBLISHER_DIR`, `PUBLISHER_PYTHON`, `BLOCKLIST`, `QUARANTINE` (comma-separated files). Exit codes: 0 ok, 1 a shot or blur problem (in the report), 2 usage, 4 lock held.

Do not run it on `captures/dry-run-20261106`. Those shots are already the published sample. As a guard, ingest skips any shot byte-identical to a file in `KNOWN_SHOTS` (default: that folder), and publish skips any tile whose blurred image the sample already shows.

For a collector acceptance folder (all named `out`), pass `--name <label>` so the provenance says which run it was.


## Live activation (2026-11-07)

**Input:** `~/thai-ui-library-collector/acceptance/launchd-def3a15170ee/out`. The collector worker's launchd-fired run of pinned release `def3a15170ee`, LIMIT=1 per firing, three runs, all `success`:

| Run id | Captured |
|---|---|
| `20261107T154238+0700-4493-0c4cb8` | finnomena.com |
| `20261107T155003+0700-9933-fbc852` | set.or.th |
| `20261107T155643+0700-13829-fc26d8` | settrade.com |

It was read only; the collector's files, lock, launchd and state were not touched. The `01-real-limit2` folder (same hosts, same day) and the `02-proofs-dev` fixture runs were not used.

**Dedupe before writes:**
- 35 shot files; 16 usable. 2 were skipped as byte-identical to the sample's source shots: `finnomena.com__account__{desktop,mobile}.jpg`.
- 14 shots were ingested → 47 Versions.
- After blur, 11 of them were pixel-identical to sample tiles, i.e. unchanged sections such as `finnomena.com__fund__mobile__t1..t5` and `set.or.th__account__mobile__t1..t3`. Publish holds those back (`sameImageAsExisting: 11`).

**Commands run, in order** (env names only, no secrets; `DATABASE_URL` and `STORAGE_DIR` unset = compose DB `thai_ui` and `~/thai-ui-library-data/storage`):

```bash
docker exec thai-ui-library-db-1 pg_dump -U thai_ui -d thai_ui --no-owner > $BACKUP/thai_ui.before.sql   # plus library.json and file lists
node db/apply-schema.mjs
node scripts/data-service.mjs ingest <input> --name collector-launchd-def3a15170ee-20261107   # twice
PUBLISHED_STORE=~/thai-ui-library-data/published-sample PUBLISHER_PYTHON=<gallery-mvp .venv python> node scripts/data-service.mjs publish   # before blur
… blur
… publish   # three times in all; the last one after commit 778f7ed added the same-image rule
```

**Before → after:**

| | Before | After |
|---|---|---|
| `product` | 525 | 525 (all three hosts already existed) |
| `page` / `screen` / `screen_version` | 1 / 6 / 12 | 7 / 47 / 59 (47 with `capture_id`, all `done`) |
| `run` | 2 | 2 |
| `screen_version` columns | 14 | 21: added `capture_id`, `capture`, `image_key_blurred`, `faces_blurred`, `width`, `height`, `blur_error`, plus index `screen_version_capture_id` |
| `library.json` sha256 | `583deb27…ff41` | `87b507ed…92d9` |
| Screens in `library.json` | 177 | 213 = 177 sample (JSON-identical) + 36 new |
| Products / flavors | 10 / 40 | 10 (identical) / 41 (+`untagged`) |
| Store image files | 354 | 426 (+72 = 36 × 2, none removed; every file name = sha256 of its bytes) |
| Private raw shots (`storage/raw/`) | 0 | 14 files, 11 MB; never served |

The 22 files that were already in the store (the same-image tiles) were re-written by the publisher's atomic rename with identical bytes; their names are still their sha256.

**Results:**

| Measure | Value |
|---|---|
| Ingest #1 | 47 new |
| Ingest #2 | 0 new, 47 already ingested |
| Publish while pending | 0 new listed |
| Blur | 47 done, 0 failed, 71 faces |
| Published, after same-image hold-back | 36 |

New per product and viewport: finnomena 4 desktop / 7 mobile, set.or.th 4 / 9, settrade 3 / 9.

**Query check** (separate process, gallery-mvp `src/library-query.mjs` at `e4546fc`, read-only, public access unless noted):
- `listFlavors` shows `untagged: 36`. `searchScreens` returns total 36, of which 12 are returned (cap); member access returns 36.
- `resolveImage` serves all 36 public files, max width 720 px, and refuses all 36 full-res keys to public.
- New image keys overlapping the sample: 0.

Examples:

| Screen id | Captured | Image | Faces | Source |
|---|---|---|---|---|
| `settrade.com__fund-da8eb8e4__mobile__t0` | 2026-11-07T08:58:33Z | `/img/public/61960b73…392.jpg` | 1 | `collector-launchd-def3a15170ee-20261107/settrade.com__fund__mobile.jpg#t0`, `/th/equities/market-summary/overview` section 1 of 3 |
| `set.or.th__account-51740a89__mobile__t0` | 2026-11-07T08:52:39Z | `/img/public/2770a2d5…08d.jpg` | 1 | `/th/about/main` section 1 of 5 |
| `finnomena.com__fund-d391b225__mobile__t0` | 2026-11-07T08:44:57Z | `/img/public/9b936ea2…151.jpg` | 0 | `/finnomenafunds/funds-call-2026/` section 1 of 6 |

**Deny check** on the live rows (read-only transaction, nothing written):
- Blocklisting `set.or.th` removes its new Screens (36 → 23) and its sample Screens.
- Treating settrade's Versions as pending or failed drops them (36 → 24).
- The DB has 0 not-done data-service Versions right now.
- Blocked, quarantined and site-failed pages never reach the DB: ingest skips them, as the tests show.

**Running services:**
- Docker Postgres `thai-ui-library-db-1` (unchanged).
- The gallery `next-server` on :3140 (Parin's, untouched).
- Since 17:03 +07, the after-collector LaunchAgent (below). It never starts a capture.

Evidence files: `~/thai-ui-library-data/backups/data-service-20261107T164814/` holds `thai_ui.before.sql`, `library.before.json`, `db-counts.{before,after}.txt`, `store-images.{before,after,added}.txt`, `ingest1/2.json`, `blur.json`, `publish0..3.json`, `verify.after.json`, `deny-check.json`.

## After-collector automation (2026-11-07)

**What it does.** Every 10 minutes, one tick of `scripts/after-collector.mjs`:

1. Reads the collector's run records `<COLLECTOR_STATE_DIR>/runs/<runId>.json`. That's the collector's own contract (`collector/collect.mjs` at `def3a15170ee`): files written atomically, with `status`, `endedAt`, `counts.captured` and `config.{out, blocklists, quarantine}`. Read only. The collector's launchd, pin and state are unchanged.
2. Takes runs with `status` `success` or `partial`, an `endedAt`, and `captured > 0`. Runs that share a capture folder (several runs on one day) go together. A run still `running`, or one with nothing captured, is recorded as `nothing_to_do`. A folder whose `shots/` is in `KNOWN_SHOTS` (the sample's source, `dry-run-20261106`) is recorded as `excluded` and never processed.
3. **Waits while the collector holds `capture-batch.lock`** (the lock file names a live pid). Nothing is written, and the next tick tries again. It never creates, removes or competes for that lock.
4. Runs `node scripts/data-service.mjs run <out> --name <folder name>`, under the data service's own Postgres advisory lock. Blocklist and quarantine are the configured files **plus the files that collector run used**, so a host the collector skips is never published.
5. Writes the outcome to the status file (atomically).

| Outcome | State | Retry |
|---|---|---|
| exit 0 | `done` | never again |
| exit 1, only failed blurs (those Versions stay `failed`, never public) | `done_with_problems` | never again |
| exit 4 (another data-service command holds the lock) | `waiting` | next tick, not counted |
| ingest error, blur still pending, DB down, crash | `retrying` | after 10, 20, 40, then every 60 min; `gave_up` after 8 attempts |

Each step is idempotent (`capture_id`, raw-bytes dedupe, atomic `library.json`), so a retry only adds what's missing. A second tick instance exits 4 on `after-collector.lock`; a stale lock with a dead pid is replaced.

**Where things are:**

| What | Path |
|---|---|
| Job | `~/Library/LaunchAgents/com.parin.thai-ui-library.data-service-after-collector.plist` (copy of `launchd/` in this repo). `StartInterval` 600, `RunAtLoad` |
| Code it runs | pinned copy `~/thai-ui-library-data/tooling/data-service-a4b89d9` (`git archive a4b89d9` + `node_modules`, read-only), like the collector's release folder |
| Status | `~/thai-ui-library-data/data-service/after-collector.json`: per run `state`, `attempts`, `nextTryAt`, `lastError`, `summary`; `lastTick` with `collectorStateFound`, `processed`, `waiting`, `collectorBusy` |
| Log | `~/thai-ui-library-data/data-service/after-collector.log`, plus `launchd.{out,err}.log` |
| Collector input | `COLLECTOR_STATE_DIR=~/thai-ui-library-data/state` (the production collector's, 09:30 daily). It doesn't exist until that job's first run, so ticks are no-ops (`collectorStateFound: false`) |

The env names set in the plist: `COLLECTOR_STATE_DIR`, `DATA_SERVICE_STATE_DIR`, `PUBLISHED_STORE`, `STORAGE_DIR`, `PUBLISHER_DIR`, `PUBLISHER_PYTHON` (gallery-mvp `.venv`), `YUNET_MODEL_DIR`, `BLOCKLIST` (main checkout's live `data/blocklist.txt` + the pinned copy's), and `QUARANTINE` (main checkout's, the collector's auto-quarantine `~/thai-ui-library-data/state/quarantine.txt`, the pinned copy's). `DATABASE_URL` isn't set, so the compose DB is used. No secrets are in the plist.

**Commands:**

```sh
node scripts/after-collector.mjs --status            # status file (no lock, no DB)
node scripts/after-collector.mjs --retry <runId>     # clear gave_up/backoff; the next tick tries it
launchctl print gui/$(id -u)/com.parin.thai-ui-library.data-service-after-collector | grep -E 'state|last exit'
launchctl kickstart gui/$(id -u)/com.parin.thai-ui-library.data-service-after-collector   # one tick now
```

To deploy a new version: `git archive <sha> | tar -x -C ~/thai-ui-library-data/tooling/data-service-<sha>`, copy `node_modules`, `git archive <sha> publisher | tar -x -C ~/thai-ui-library-data/tooling/publisher-<sha>`, point the plist's three paths and `PUBLISHER_DIR` at them, then `launchctl bootout` and `bootstrap` the job.

**Evidence:**

- `tests/after-collector.test.mjs`: 8/8 on its own test DB, with the real Python blur. The tests cover:
  - picking and grouping runs, and backoff;
  - the collector lock (waits, writes nothing);
  - DB unreachable (attempt 1, backoff, an early tick doesn't retry, `--retry` clears it);
  - the collector run's quarantine file honored (its host gives 0 Versions);
  - end to end, a finished run is ingested, blurred and published, and a second tick changes nothing;
  - an unreadable shot keeps the run `retrying` while its good shots are already published.
- Each gate was broken on purpose and its test failed: ignore the collector lock, drop the run's quarantine, ignore `nextTryAt`, re-run `done` runs. All passed again after restoring.
- `data-service`, `run` and `storage` tests: 13/13.
- **Real data, live DB and store** (pinned copy, scratch status dir, against the acceptance collector state with its 3 runs, already ingested under another label): 1 folder processed and `done`. 16 usable shots skipped (14 as already-ingested bytes, 2 as sample bytes), **0 new Versions** (59 → 59). `library.json` is byte-for-byte the same JSON apart from `generatedAt` (213 = 177 + 36), and no image files were added. Backup first: `~/thai-ui-library-data/backups/after-collector-20261107T170305/library.json`.
- After the LaunchAgent loaded, the first tick at 17:03 exited 0 with `collectorStateFound: false, processed: 0`. The collector job is unchanged (`not running`, never exited).

**Stop or roll back (not executed):** `launchctl bootout gui/$(id -u)/com.parin.thai-ui-library.data-service-after-collector`, then optionally move the plist out of `~/Library/LaunchAgents`. That stops all automatic writes. What it already published rolls back as below. The status file, the log and the pinned folders are inert. Deleting them is optional; ask first.

**Limits:** it needs Docker Postgres up; if it's down, attempts back off and reach `gave_up` after about 5.5 h (fix, then `--retry`). `PUBLISHER_PYTHON` lives in the gallery-mvp worktree; if that `.venv` moves, blur fails, Versions stay `pending` (never public) and the run keeps `retrying`. A blocklist change reaches `library.json` only at the next publish.

## Rollback (not executed)

1. **Gallery back to the 177 sample:** `cp ~/thai-ui-library-data/backups/data-service-20261107T164814/library.before.json <store>/library.json.tmp && mv <store>/library.json.tmp <store>/library.json`, then restart the gallery. This is enough on its own; everything else is inert.
2. **Added images:** the 72 files in `store-images.added.txt` are unreferenced after step 1. Deleting them is optional and destructive; ask first.
3. **DB rows:** the data-service rows are `capture_id IS NOT NULL` (47 Versions, plus their 41 new Screens and 6 new Pages). Removing them is a delete, so ask first. The alternative is to restore `thai_ui.before.sql` into a new database and compare. The added columns are harmless to leave.
4. **Private raw shots:** `storage/raw/` (14 files) is safe to keep.

## Smoke evidence (isolated DB, earlier)

Smoke run on real collector output: the `dry-run-20261106` capture cut to two sites, finnomena.com (6 usable shots) and sec.or.th (HTTP 403). Isolated DB `thai_ui_ds_smoke_1107`, scratch private storage, and a scratch store seeded with a copy of the live `library.json`.

| Step | Result |
|---|---|
| ingest #1 | 6 shots → 27 Versions `pending`; sec.or.th skipped as `site failed` (2 shots) |
| publish before blur | 0 new Screens; 177 sample Screens kept |
| ingest #2 | 0 new, 27 already ingested; DB has 27 rows, 27 distinct `capture_id` |
| blur | 27 done, 0 failed, 46 faces blurred, 5.2 s |
| publish | 204 Screens = 177 kept + 27 new (9 desktop, 18 mobile) |
| query through gallery-mvp `library-query.mjs` (`e4546fc`), public access | `untagged` lists 27; search total 27, returns 12 (public cap); `getScreen`, `getScreenSource` (title, path, section 1 of 6), `getScreenSize` work; `resolveImage` serves the public file (720 × 2378 px) and refuses the full-res key (`unknown_image`); sec.or.th has 0 Screens |
| sample untouched | base `screens` and `products` JSON identical to before |
| by eye | finnomena home desktop t0 (22 faces): faces blurred, watermark tiled, 720 px wide |
| kill mid-ingest (`kill -9`, full dry-run folder, own DB, dropped afterwards) | after the kill: 153 Versions / 43 shots / **0 rows in half-recorded shots**; the resume added 15 → 168 / 48 / 0 |

Tests (`node --test`, each with its own `TEST_DATABASE_NAME`):

- `tests/data-service.test.mjs` passes 8/8 with the real Python blur, including the two dedupe rules; each rule fails its test when disabled. Without `PUBLISHER_PYTHON`, the blur test is skipped.
- The gates were checked by breaking them. With the publish filter's `done` check removed and ingest's blocked/site-failed rules turned off, 4 of the 6 tests fail. After restoring, 6/6 pass.
- Existing `tests/run.test.mjs` and `tests/storage.test.mjs` pass 5/5.
- `npm test` was not used, because it runs `db:up`, which applies the schema to the shared `thai_ui`.

Leftover: `thai_ui_ds_smoke_1107` (smoke DB, kept as evidence; drop it when done) and the scratch folder of this session. Nothing on `thai_ui` was written during the smoke; the live activation came later (above).

## Commits

- `dc8238b` Log the data service ownership and file plan
- `4c08ac5` Ingest collector captures, blur them, and publish them to the gallery store
- `9c4c888` Test the data service from capture folder to published store
- `d24b866` Write the data service handoff and log the result
- `bd8b720` Skip shots whose bytes are already published or ingested
- `778f7ed` Do not list a tile twice when the sample already shows the same image
- `59dbd78` Record the local activation of the data service
- `34f4be1` Run the data service after each finished collector run, with lock, status and retry
- `a4b89d9` Say in the status file whether the collector's state folder was found
- (this update: LaunchAgent plist, handoff)

## Hosted blocker

**BLOCKER:** ADR 0001 names Neon and R2, but nothing is signed up. This Mac has no Neon or R2 config, CLI or env var (`~/.config/neonctl`, `~/.wrangler`, `~/.aws` are absent, and there's no `DATABASE_URL`, `NEON_*`, `R2_*` or `CLOUDFLARE_*`). A Vercel CLI config exists, but it is not Neon or R2, and using it would be a provisioning decision. I didn't create, buy or substitute anything.

Recommended minimal setup, free tiers, on Parin's approval:

1. **Neon free project** (Postgres with pgvector). No code change: set `DATABASE_URL=<neon url with sslmode=require>`, then `node db/apply-schema.mjs`. Approval scope: one Neon account and project, free plan, schema applied.
2. **Cloudflare R2 bucket** (free tier, 10 GB) for `images/public` and `images/full`. Needs:
   - (a) a small upload step after `publish`: sync the store folder to the bucket. It isn't built, because there's no bucket to test against.
   - (b) a gallery change, because `resolveImage` returns a local `filePath` and `/img/...` reads the disk. Env names, to be confirmed at setup: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.

   Approval scope: one Cloudflare account and bucket, free plan, a token scoped to that bucket.
3. Until both exist, the gallery stays local and reads the folder, which works now.

## For the gallery (Parin)

No edit is needed for new Screens to show. Things to know:

- **Restart to pick up a publish (needed now: 36 new Screens are waiting; and after every automatic publish).** The after-collector job only rewrites `library.json`; it doesn't (and must not) restart the gallery. `gallery/lib/library.ts` caches the loaded library for the life of the process (`loaded ??= open()`), so a running `next start` or `dev` keeps the old `library.json` until it restarts. To make it live, re-read when the file's mtime changes.
- **`untagged` page type.** New Screens are published as `untagged`. The query service derives eligible page types from page jobs without changing the published file. The gallery places page types it does not group under "Other page types".
- **Product names are domains** for hosts the seed doesn't know (`product.name` is set from the domain on first sight). The 525 seeded Products keep their names.
- `thaiRatio` and `tileText` are null for new Screens, because the collector doesn't record tile text.
- The extra fields (`publishedBy`, `captureId`, `facesBlurred`) are safe to ignore.
