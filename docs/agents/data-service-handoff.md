# Data service handoff

2026-11-07. Branch `Parinno/data-service` (from main `19d8ea4`), local commits only. Nothing merged, pushed, deployed or signed up.

## Where it stands

| Path | State |
|---|---|
| Local: capture folder → Postgres → face blur → published store → gallery query | **Works.** Smoke-tested on real collector output with an isolated DB and scratch store (evidence below) |
| Local wiring on the dev DB `thai_ui` and the live store `~/thai-ui-library-data/published-sample` | **Live since 2026-11-07 ~16:55 +07** (owner-authorized). 36 new Screens from a real collector launchd run are published next to the 177 unchanged sample Screens. See "Live activation" |
| Running gallery on :3140 | **Still shows the old 177.** It caches `library.json` per process (started 14:51); new URLs 404 until Parin restarts it. Not restarted |
| Hosted (Neon + R2, ADR 0001) | **Blocked: not configured.** There's no Neon or R2 account config, CLI, or env var on this Mac. See "Hosted blocker" |
| Frontend | **No code change needed** for new Screens to appear. Two small adoption points are listed under "For the gallery" |

## Architecture

```
collector (launchd, other worker)          data service (this branch)                          gallery (Parin)
captures/<date>/results.json  ─ ingest ─▶  Postgres: product/page/screen/screen_version        reads PUBLISHED_STORE
captures/<date>/shots/*.jpg                 blur_state 'pending', raw shot → STORAGE_DIR/raw/   via src/library-query.mjs
                                 ─ blur ──▶ publisher (YuNet + 720 px watermark), unchanged
                                            → PUBLISHED_STORE/images/{full,public}/<sha256>.jpg
                                            blur_state 'done' | 'failed' | stays 'pending'
                                 ─ publish ▶ PUBLISHED_STORE/library.json (atomic rename)  ───▶ isServable, public cap 12
```

- `scripts/data-service.mjs ingest|blur|publish|run`: the CLI. It holds one Postgres advisory lock, so two data-service commands never run at once (exit 4).
- `src/capture-ingest.mjs`: picks usable shots and records them. Each shot is one transaction.
- `src/blur-pending.mjs` + `scripts/blur_worker.py`: run the gallery-mvp `publisher` package as is (cutting, YuNet blur, public variant, watermark). The package is pinned by `git archive e4546fc publisher` into `~/thai-ui-library-data/tooling/publisher-e4546fc/`. The worker never writes the unblurred tile.
- `src/library-publish.mjs`: builds `library.json` from Versions where blur is `done` and both blurred files exist in the store.
- `db/schema.sql`: additive only (`ADD COLUMN IF NOT EXISTS`) plus a partial unique index on `capture_id`. Existing rows are untouched.

### Configured resources (redacted)

| Resource | What | Status |
|---|---|---|
| Postgres | Docker `thai-ui-library-db-1`, `localhost:54329`, pgvector pg17, dev DB `thai_ui` (525 Products, 12 Versions, 2 Runs) | healthy; read-only checks only. Credentials are the compose dev defaults in `docker-compose.yml` |
| Private storage | `STORAGE_DIR` (default `~/thai-ui-library-data/storage`); raw shots are kept at `raw/<sha256>.jpg` | local only, never served |
| Published store | `PUBLISHED_STORE`; the gallery's default is `~/thai-ui-library-data/published-sample` (177 sample Screens) | not written by this branch |
| Python | gallery-mvp `.venv` (opencv 5.0.0, pillow 13.0.0), YuNet model in `~/thai-ui-library-data/models` | present (machine-specific) |
| Neon / R2 | none | see blocker |

## Collector contract (input)

Checked against `scripts/capture-batch.mjs` and the collector worker's `collector/collect.mjs` and `page-capture.mjs` (read-only). Both write the same shape.

- `<capture folder>/results.json` = `{ sites: [...], results: [...] }`, written atomically.
  - `sites[]`: `site`, `home`, `mainBlocked`, optional `stealthBlocked` and `hardFail`.
  - `results[]`: one record per page and viewport: `site`, `url`, `finalUrl`, `viewport` (`probe-default` | `desktop` | `mobile`), `pageKind` (`home` | `fund` | `account`), `status`, `title`, `lang`, `textLen`, `blockText`, `error`, `shot` (`ok` | `clipped` | `error: …`).
- `<capture folder>/shots/<site>__<pageKind>__<viewport>.jpg` is the full-page shot. The `__noscroll` and `__probe` files are ignored.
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
- Flavor: `untagged` (`{ id: "untagged", name: "untagged", nameTh: null }`). The $0 plan has no tagger, and the gallery puts an unknown page type under "Other page types".
- Entries without `publishedBy` (the sample) are copied through as they are. A blocklisted domain's Screens and Product are removed. `sample` and `sampleNote` are kept from the existing file.
- Each publish rebuilds every `data-service` entry from Postgres. A Version that stops being servable (blocklisted, or reset) drops out on the next publish.

Postgres provenance per Version (`screen_version.capture` jsonb): folder, file, site, pageKind, url, finalUrl, title, lang, HTTP status, shot result, viewport, device (`cssWidth`, `deviceScaleFactor`, `imageWidth`, `imageHeight`), capturedAt (shot file time), raw key, tile (`top`, `height`, `count`).

## Safety: migration, backfill, idempotency

- **Schema** is additive and safe to re-apply. Nothing is dropped, renamed or backfilled. Old rows keep `capture_id` NULL, and the data service ignores them.
- **Idempotent ingest:** `capture_id` includes the shot's sha256 prefix, so re-ingesting the same folder adds nothing. A same-day re-capture with new bytes becomes a new Version.
- **Interrupted ingest:** one transaction per shot. A killed run leaves only whole shots, and the next run fills in the rest.
- **Not served before done:** `library.json` lists only `done` Versions whose blurred files already exist in the store, and it is replaced by rename after fsync.
- **Blur:** a detector error marks the Version `failed`, which is never public. A store write error leaves it `pending`, and the next `blur` retries it.
- **Not touched:** existing corpus and images, the 720 px public width, the watermark, YuNet settings, public cap, `isServable`, the collector's files, lock, launchd and routines.

## Wire it locally (done once, 2026-11-07; repeat on a new machine)

Once per machine:

```bash
cd <this checkout> && npm ci
mkdir -p ~/thai-ui-library-data/tooling/publisher-e4546fc
git archive e4546fc publisher | tar -x -C ~/thai-ui-library-data/tooling/publisher-e4546fc
node db/apply-schema.mjs              # additive columns on the dev DB thai_ui (DATABASE_URL unset = compose DB)
```

After each collector run (manually or as a step after the collector; this branch adds no schedule):

```bash
PUBLISHED_STORE=~/thai-ui-library-data/published-sample \
PUBLISHER_PYTHON=<python with opencv, numpy, pillow> \
  node scripts/data-service.mjs run ~/thai-ui-library-data/captures/<YYYY-MM-DD>
```

Env names: `DATABASE_URL`, `STORAGE_DIR`, `PUBLISHED_STORE` (required for blur, publish and run), `PUBLISHER_DIR`, `PUBLISHER_PYTHON`, `BLOCKLIST`, `QUARANTINE` (comma-separated files), `YUNET_MODEL_DIR`. Exit codes: 0 ok, 1 a shot or blur problem (in the report), 2 usage, 4 lock held.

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
- Nothing new is scheduled. No post-collector automation was added; for now the command is run by hand after a collector run.

Evidence files: `~/thai-ui-library-data/backups/data-service-20261107T164814/` holds `thai_ui.before.sql`, `library.before.json`, `db-counts.{before,after}.txt`, `store-images.{before,after,added}.txt`, `ingest1/2.json`, `blur.json`, `publish0..3.json`, `verify.after.json`, `deny-check.json`.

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
- (this update)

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

- **Restart to pick up a publish (needed now: 36 new Screens are waiting).** `gallery/lib/library.ts` caches the loaded library for the life of the process (`loaded ??= open()`), so a running `next start` or `dev` keeps the old `library.json` until it restarts. To make it live, re-read when the file's mtime changes.
- **`untagged` page type.** New Screens show under "Other page types" as `untagged` until a tagger runs. Its name comes from `UNTAGGED_FLAVOR` in `src/library-publish.mjs`; say if you want a different label or a Thai name.
- **Product names are domains** for hosts the seed doesn't know (`product.name` is set from the domain on first sight). The 525 seeded Products keep their names.
- `thaiRatio` and `tileText` are null for new Screens, because the collector doesn't record tile text.
- The extra fields (`publishedBy`, `captureId`, `facesBlurred`) are safe to ignore.
