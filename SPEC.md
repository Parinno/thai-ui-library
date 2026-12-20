# Capture to production: spec

How a Screen gets from a Thai website to the public gallery. This describes the system as it runs today. Operating detail (env vars, manual runs, ledger format) lives in `docs/agents/daily-capture.md` and `collector/README.md`; decisions live in `docs/adr/`.

## Goal

Every day, without anyone at the keyboard, capture new Thai sites and fill in missing pages of known ones, then publish the result to the hosted gallery.

## Scope

In scope: the daily capture jobs, the after-collector data service, the B2 upload, the gallery's read path, and the health check.

Out of scope: tagging and Flavors (ADR 0002), Mobile App capture. The MCP server's read path is in scope here (ADR 0005, ADR 0010); its tool list is not.

## Flow

```mermaid
flowchart TD
  seed["seed-refresh<br/>Mon 10:00"] -->|appends new hosts| queue[("seed/queue.jsonl")]

  queue --> new["collector, MODE=new<br/>daily 06:00, 15 sites"]
  ledger[("state/captured-hosts.json<br/>ledger")] --> backfill["collector-backfill, MODE=backfill<br/>daily 07:00, 15 sites"]
  new -->|"waits for lock<br/>up to 4 h"| backfill

  new --> captures[("captures/YYYY-MM-DD<br/>screenshots + results.json")]
  backfill --> captures
  new --> runs[("state/runs/*.json<br/>run records")]
  backfill --> runs
  new --> ledger
  backfill --> ledger

  tick["after-collector<br/>launchd, every 10 min"] --> busy{"collector<br/>holds the lock?"}
  runs --> tick
  busy -->|yes| wait["log 'wait for the next tick'<br/>exit"]
  busy -->|no, finished runs waiting| run["data-service run"]
  busy -->|no, nothing new| idle["exit"]

  colima["Colima VM<br/>brew services, starts at login"] -->|"restart: unless-stopped"| pg[("Postgres<br/>127.0.0.1:54329")]

  subgraph mac["data-service run (on the Mac)"]
    direction TB
    check["exclusion check<br/>domain + home page"] -->|"adult, gambling, piracy"| skipped["skipped<br/>no Screen is cut"]
    check --> ingest["ingest<br/>shots → Postgres + storage/raw"]
    ingest --> cut["blur step<br/>cut Screens, write full + public JPEGs"]
    cut --> icons["icons<br/>fetch Product icons"]
    icons --> publish["publish<br/>rewrite library.json"]
    publish --> cap{"bucket + new bytes<br/>> 9 GB?"}
    cap -->|no| upload["upload<br/>missing images first,<br/>library.json last"]
    cap -->|yes| refuse["refuse upload<br/>report.upload.error"]
    upload -->|upload ok| sweep["cleanup<br/>delete local raw shots and old capture shots<br/>that B2 and the database confirm"]
  end

  run --> check
  ingest --> pg
  captures --> check
  publish --> stage[("staging directory<br/>PUBLISHED_STORE<br/>new files + library.json")]
  stage --> upload
  upload --> b2[("Backblaze B2<br/>thai-ui-library-parin/published/")]
  b2 -->|"one ListObjects<br/>per run"| publish

  b2 -->|"read-only key<br/>library.json HEAD every 5 min<br/>image bytes on a CDN miss"| gallery["Gallery on Vercel<br/>thai-ui-library.vercel.app"]

  sweep -.deletes.-> captures
  sweep -.deletes.-> raw[("storage/raw")]
  ingest -.writes.-> raw

  health["capture-health.mjs<br/>Orca precheck"] -.reads.-> runs
  health -.reads.-> status[("data-service/after-collector.json")]
  run --> status
```

## Components

| Component | Where it runs | Trigger | Code |
|---|---|---|---|
| Seed refresh | Mac, launchd `com.parin.thai-ui-library.seed-refresh` | Mon 10:00 | `scripts/refresh-seed-queue.mjs` |
| Collector (new) | Mac, launchd `com.parin.thai-ui-library.collector` | Daily 06:00 | `scripts/capture-batch.mjs`, pinned by `collector/deploy.sh` |
| Collector (backfill) | Mac, launchd `com.parin.thai-ui-library.collector-backfill` | Daily 07:00 | same script, `MODE=backfill` |
| After-collector | Mac, launchd `com.parin.thai-ui-library.data-service-after-collector` | Every 600 s, and at load | `scripts/after-collector.mjs`, pinned copy in `~/thai-ui-library-data/tooling/data-service-<sha>` |
| Data service | Mac, started by the after-collector | Per finished run | `scripts/data-service.mjs` |
| Publisher | Mac, Python, called by the data service | Per finished run | `publisher/`, pinned copy in `~/thai-ui-library-data/tooling/publisher-<sha>` |
| Postgres | Mac, Docker in Colima, `docker-compose.yml` service `db` | Always on: Colima starts at login, the container restarts with Docker | `db/` |
| Image and library store | Backblaze B2, private bucket `thai-ui-library-parin` | Written by upload | `src/storage.mjs` |
| Gallery | Vercel project `thai-ui-library` | Per page request | `gallery/`, `src/library-query.mjs` |
| Health check | Mac, Orca automation precheck | Orca schedule | `scripts/capture-health.mjs` |

## Behaviour

### Capture

- A site is its home page plus up to 11 more pages (one per page kind), at Desktop and Mobile.
- Only one collector holds `state/capture-batch.lock` at a time. Backfill waits up to 4 h for the 06:00 run to finish.
- A `robots.txt` that answers 5xx, times out or cannot be reached closes the site: no page is loaded. It counts as a transient hard fail (a strike), not a denial; a backfill host gets no strike. A missing `robots.txt` (4xx) allows everything.
- When a site gives no answer at all, the collector asks public DNS (1.1.1.1, then 8.8.8.8) about the name before it counts a strike (`collector/own-side-fault.mjs`). There is no strike when the computer's lookup failed but public DNS finds the name, or when public DNS cannot be reached either. The site is still not loaded, the run record says `no strike` and why, and a later day tries again. A name public DNS does not find, and a server that drops the connection while public DNS answers, still get the strike.
- The collector keeps each home page's title, description and first 6,000 characters of text in `results.json`, for the exclusion check.
- Every run writes a record to `state/runs/<runId>.json` with its status (`success`, `partial`, or a failure), counts, heartbeat, and free disk. Exit 2 means `partial` and is a normal outcome.

### Exclusion check

- Before any shot is recorded or cut, ingest judges each site on its domain and home page (`excludedReason` in `src/category-rules.mjs`) and skips every page of an adult, gambling or piracy site, with `excluded: <why>` in the run report. A capture folder without the home page text is judged on domain and title.
- A line in `data/seed/category-overrides.txt` decides instead of the rule: `excluded` drops the site, a category lets it in.
- The rule reads what the page says about itself. A site whose home page says nothing (a bare sign-in or forum page) is stopped only by `data/blocklist.txt`. The seed list builder applies the same rule to names.

### Postgres

- Docker runs in a Colima VM (profile `default`: 2 CPU, 2 GiB, settings in `~/.colima/default/colima.yaml`). `brew services start colima` registers the launchd agent `sh.brew.colima`, which runs `colima start -f` at login and starts it again if it exits.
- The `db` service has `restart: unless-stopped`, so it comes back whenever Docker starts. A `docker compose stop` stays stopped until `npm run db:up`.
- The port is bound to `127.0.0.1:54329` only. Data is in the volume `thai-ui-library_pgdata`. The compose project is named `thai-ui-library`, so every checkout and worktree shares this one container.
- If Postgres is down, ingest fails and the after-collector backs off, reaching `gave_up` after about 5.5 h; fix it, then `--retry <runId>`.

### After-collector

- Each tick is a short process. With nothing new to do it only reads a few JSON files and exits.
- It never runs while a collector holds the capture lock. Finished runs wait, then go through together in one `data-service run`.
- The outcome of each run is recorded in `data-service/after-collector.json` (`done`, `retrying`, `gave_up`, with the summary). `--retry <runId>` clears a run so the next tick tries it again.
- Hosts on the blocklist or in quarantine are never published, including the lists the collector run itself used.

### Publish

- `library.json` is rebuilt from every Version in state `done`. A Screen is included when its full and public images are in the staging directory or already in the one `ListObjects` of `published/` (`storeHas` in `library-publish.mjs`). There is no per-file HEAD. Icons use that same listing.
- If the listing fails, publish writes nothing and upload does not run. Publish also writes nothing when any key named by the current library is neither in the listing nor in the staging directory (a partial listing must not shrink `library.json`), when a done Version's images are in neither place (those bytes would not be cut again), or when B2 has image objects but neither side has a `library.json`. A B2 cap or a wrong prefix cannot drop Screens from prod.
- Upload finishes only when every staged image key is in the listing. Cleanup refuses, and deletes nothing, while any staged image is missing from that listing. A failed upload or the 9 GB guard leaves the staged files in place.
- When the staging directory has no `library.json`, publish reads the current one from B2 with one GET. When the file is already there, that GET is skipped. The local file wins if both exist, because it may be a publish that has not uploaded yet.
- Image keys are content hashes (`images/<variant>/<sha256>.jpg`), so the same image is never stored twice. The staging directory only has to hold files written in this run. Images already on B2 stay there; upload never deletes an object.

### Upload and serve

- Credentials come from `~/thai-ui-library-data/.env`, loaded through `DATA_SERVICE_ENV_FILE` in the after-collector plist. The Mac uses the `thai-ui-library-mac` key (read and write on the bucket). Vercel uses `thai-ui-library-vercel-ro` (read only, `published/` only). The master key is never used by code.
- Only images the bucket does not have are sent. `library.json` goes last, so the gallery never points at an image that is not there yet.
- Before sending, the upload checks bucket size plus new bytes against 9 GB (the free tier is 10 GB and the account cap is $0). Over the limit, nothing is sent and the error is in the run report.
- One data-service run that has B2 configured makes one `ListObjects` of `published/` (one request per 1000 keys; the live store is a few hundred objects, so one request) and the existing whole-bucket listing that enforces the 9 GB guard. It does not HEAD or GET image objects. It GETs `library.json` (about 4.7 MB) only when the staging copy is missing. The S3 client uses one attempt, so a cap error is not repeated.
- The gallery does not list the bucket. `library.json` is about 4.7 MB. It is gzipped and stored in the Vercel Runtime Cache under keys that include its etag and a sha256 of the stored bytes, each piece under 2 MB. A warm process rechecks with `HeadObject` every five minutes and does not read or rewrite that cache entry when the etag matches. The body is downloaded only when the etag changed, or when the stored bytes do not match the hash. Copies of this module share one timer. A failed check keeps the previous text, or the hash-verified cached copy when this process has none, and waits five minutes. A new publish shows up on the next request after that interval, about five minutes. Lists, grids and thumbnails read the 720 px public image (`images/public/`); the Screen page reads the full image (`images/full/`). A successful image response is immutable and cached for a year at the browser and on Vercel's CDN (`Cache-Control`, `CDN-Cache-Control`, `Vercel-CDN-Cache-Control`). Image bytes are not stored in the Runtime Cache. A screen with no public file falls back to the full image. A B2 cap error is `no-store`, and this process pauses every image fetch for a minute. A missing image is remembered in the process for a minute; the HTTP response stays `no-store`.
- A gallery process that is not on Vercel (local `npm run dev` with `PUBLISHED_STORE_B2_PREFIX`) reads `library.json` from B2 the same way, and fetches each image once from `https://thai-ui-library.vercel.app/img/...` instead of from B2. A CDN hit does not spend B2. A 403 or 503 is returned once and not retried.
- The MCP server, when the five `B2_*` settings are set, GETs `library.json` once at startup and HEADs it on the next tool call after five minutes, not on a timer. It does not download image bytes from B2. `get_section_image` fetches that same CDN URL, one request, and a failure is an error to the client with no retry. `PUBLISHED_STORE` is ignored in that mode. Without B2 settings it still reads a local folder.

### Local cleanup

- At the end of `data-service run`, and only when the upload in that same run succeeded (not skipped, refused or failed), the run sweeps everything eligible, not just its own files. If anything cannot be confirmed the file is kept and counted under its reason.
- `storage/raw/<sha256>.jpg`: deleted when every Version cut from it is `done` and its full and public images are on B2. When the staging file is still present, its size must match the listed object. When it is already gone, the content-addressed key being listed is enough. A pending or failed Version keeps the raw shot.
- `captures/<date>/shots/*.jpg`: deleted for a date before today (Asia/Bangkok) when every collector run that captured shots into that folder is `done` in the after-collector status. A run that captured nothing does not block deletion: after-collector state `nothing_to_do`, or `counts.captured` 0 on a run that has ended (`endedAt` set and status is not `running`). A live run starts at captured 0 and still blocks. A positive `captured` count still has to be `done`, even if the status says `nothing_to_do`. A folder with no run record at all keeps its shots. `results.json` and other small files stay. `captures/dry-run-20261106` (`KNOWN_SHOTS`) is never touched. The staging directory is not a capture folder and cleanup does not delete it.
- A raw shot whose full and public keys are listed on B2 is deleted even when those files are already gone from the staging directory. When a local copy is still there, its size must still match the listed object. Cleanup reuses the run's listing and does not list the prefix again.
- The count of files and bytes freed is in the run report (`report.cleanup`) and the after-collector summary. `node scripts/data-service.mjs cleanup --dry-run` (or `run --dry-run`) reports what would go and deletes nothing.

## Guards

| Guard | Rule |
|---|---|
| Disk | Collector refuses to start, or stops early, under `MIN_FREE_GB` (20) |
| Lock | One collector at a time; one after-collector tick at a time; one data-service command at a time |
| Bad host | 3 hard fails puts a host in `data/quarantine.txt` |
| Unwanted content | Adult, gambling and piracy sites are skipped before cutting (the exclusion check) |
| Refusal unknown | An unreadable `robots.txt` closes the site |
| Takedown | `data/blocklist.txt` hosts are never captured or published |
| Storage cost | Upload refuses to take the bucket past 9 GB |

## Monitoring

`scripts/capture-health.mjs` prints one line per problem in the last 24 h and exits 0 when something needs attention (Orca wakes the agent only on exit 0). It flags:

- no collector run in the window, or a run with no heartbeat for over 30 min
- a run that ended in failure, or more than 30% of its sites failed or denied. A backfill run that ended `empty` (no host needed backfilling) is healthy; a new run that ended `empty` (the queue ran out) is flagged
- under 30 GB free
- a missing after-collector status file, a finished run not picked up after 30 min, a run not `done` after 2 h, ingest errors, or failed cuts
- a launchd job whose last exit code is bad (0 and 2 are fine for `collector`, 0, 2 and 3 for `collector-backfill`, 0 for the rest). `LAUNCHD_LABEL_PREFIX` (default `com.parin.thai-ui-library.`) sets the labels it asks `launchctl` about, so tests can use fake jobs

Known false alarm: "not picked up after 30 min" fires while a backfill still holds the lock and the after-collector is waiting on purpose.

## Open questions

- The staging directory (`PUBLISHED_STORE`, today `~/thai-ui-library-data/published-sample`) can be deleted after the launchd job is pinned to a build that reads presence from B2 (ADR 0010). The previous pin treats a missing local file as unpublished and the next upload would remove those Screens. The path in the plist can stay: the next run recreates it and writes only new files plus `library.json`.
- A capture day whose run captured shots and never reaches `done` (failed, retrying, or gave up) keeps its shots until that run is `done`. A run that captured nothing does not keep them.
- The health check should not count a finished run as stuck while the capture lock is held.

## Keeping this spec current

Any change to a job, schedule, path, guard, key, or step in the flow above updates this file in the same commit. See `AGENTS.md`.
