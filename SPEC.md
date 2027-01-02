# Capture to production: spec

How a Screen gets from a Thai website to the public gallery. This describes the system as it runs today. The daily run is on GitHub Actions (ADR 0011). Operating detail of the collector (env vars, manual runs, ledger format) lives in `collector/README.md`; decisions live in `docs/adr/`.

## Goal

Every day, without anyone at the keyboard, capture new Thai sites and fill in missing pages of known ones, then publish the result to the hosted gallery.

## Scope

In scope: the daily capture run, the data service, the state it keeps in B2, the B2 upload, the gallery's read path, and the alert.

Out of scope: tagging and Flavors (ADR 0002), Mobile App capture. The MCP server's read path is in scope here (ADR 0005, ADR 0010); its tool list is not.

Tracker: GitHub Issues is where this work is tracked (ADR 0013). The alerts in the flow below comment on issue #73. The Mac's daily check, its fix after a failed run, and its agent dispatch and pull-request review are not in this flow; they stay in force until the GitHub Actions factory workflows that replace them merge, one at a time (ADR 0013, `docs/agents/runner-agents.md`).

## Flow

```mermaid
flowchart TD
  cron["schedule 07:07 and 14:17 Asia/Bangkok<br/>or a manual start"] --> gate{"gate<br/>the machine is the writer,<br/>published under 18 h ago,<br/>a private repository's workflows<br/>at 1600 minutes,<br/>or bucket at 9 GB?<br/>at 8 GB it comments on #73"}
  gate -->|"yes, or visibility or minutes<br/>cannot be read"| alert
  gate -->|no| load["load<br/>pointer, then queue, ledger, lists<br/>and database dump from state/"]
  state[("B2 state/<br/>pointer.json + 14 sets")] --> load
  keys["B2 key by ref string<br/>refs/heads/main: the live pair, other refs: the trial pair<br/>a missing trial secret gives an empty value, no fallback"] --> state
  load -->|"state does not go with<br/>the live library.json"| alert
  load --> pg[("Postgres<br/>service container")]
  load --> held{"usable captures kept<br/>from this same state?"}
  held -->|"yes: no site is captured again"| ds
  artifact[("Actions artifact<br/>kept-captures, 3 days")] --> held
  held -->|no| seed["seed refresh<br/>first run of the week"]
  seed --> new["collector, MODE=new<br/>12 sites, the day's 36 min"]
  new --> thai{"home page in Thai,<br/>or a .th site?"}
  thai -->|yes| pick
  thai -->|"no, or no usable page"| address{"public Thai home at the address<br/>the seed refresh found, or at th.?"}
  address -->|yes| pick
  address -->|no| strike["strike<br/>nothing is captured"]
  pick["pages of one visit, at most 10, one site at a time:<br/>home, page kinds, not-found, empty cart,<br/>then links with a new address shape.<br/>Each page keeps the words of the link that led to it;<br/>the home page keeps the names it gives its site"]
  pick --> shot{"each page shot:<br/>address new for the site,<br/>layout under 75% like a kept one,<br/>not wholly blank,<br/>not an error screen?"}
  shot -->|no| dropped["no shot kept<br/>results.json says why"]
  new -->|"none of 5 or more taken"| alert
  new --> backfill["collector, MODE=backfill:<br/>what the new sites leave of the day's 36 min,<br/>one site a run, fewest rounds first;<br/>CAPTURE_DEEPEN on: 10 more pages in all per site,<br/>off: 3 rounds a site, 12 min"]
  backfill --> revisit["read links at the saved home URL,<br/>or start from the queue if none is saved"]
  revisit -->|"home opens"| pick
  editions[("data/site-editions.tsv<br/>in the repository")] -->|"its sites first,<br/>from their Thai address"| new
  released[("data/released-hosts.txt<br/>in the repository")] -->|"its hosts off the<br/>Thai-connection list first"| new
  editions -->|"pages taken elsewhere<br/>are not listed"| ds
  shot -->|"yes: JPEG quality 85"| check["exclusion check<br/>domain + home page"]
  check -->|"adult, gambling, piracy"| skipped["skipped<br/>no Screen is cut"]
  check --> ds["data-service run --no-upload<br/>ingest, cut and mark blank Sections,<br/>icons, publish without them"]
  ds --> pg
  ds -->|"publishing fails here<br/>or in an upload below"| keep["keep the captures<br/>and collector files,<br/>under 400 MB of artifacts"]
  keep --> artifact
  keep --> alert
  ds --> guard{"more than 2% of entries<br/>lost beyond the blocklist?"}
  guard -->|yes| alert
  guard -->|no| images["upload missing images"]
  images --> set["save a new state set"]
  set --> library["upload library.json"]
  library --> pointer["move the pointer,<br/>prune old sets"]
  images --> b2[("B2 published/")]
  keys --> b2
  library --> b2
  set --> state
  pointer --> state
  pointer --> alert{"alert step, always:<br/>nothing new for 48 h?"}
  alert -->|yes| issue["comment on GitHub Issues #73"]

  merge["push to main<br/>or to a pull request"] --> built{"ignoreCommand:<br/>gallery/, src/, data/names/ or .vercelignore changed<br/>since the last deploy?"}
  built -->|"yes, or cannot<br/>be compared"| gallery
  built -->|no| kept["no deploy<br/>the CDN keeps its images"]

  b2 -->|"read-only key<br/>library.json HEAD every 5 min<br/>image bytes on a CDN miss"| gallery["Gallery on Vercel<br/>thai-ui-library.vercel.app"]
  gallery -->|"save library.json<br/>when it changed"| saved[("Vercel Runtime Cache<br/>last library.json")]
  saved -->|"first request of<br/>a new process"| gallery
  names[("data/names/<br/>in the repository")] -->|"site and page names,<br/>page types derived when read"| gallery
  b2 -->|"library.json carries the menu words and site names<br/>the naming rules read"| gallery
  b2 -->|"library.json<br/>if changed since<br/>the last build"| build["Vercel build"]
  build -->|"each deployment carries<br/>a copy of library.json"| gallery
```

## Components

| Component | Where it runs | Trigger | Code |
|---|---|---|---|
| Capture workflow | GitHub Actions, `ubuntu-latest`, one job | 07:07 and 14:17 Asia/Bangkok, manual start, `tmp/capture-*` push or a manual start of another branch (trial) | `.github/workflows/capture.yml` |
| Run driver | In the job | Per run | `scripts/cloud-run.mjs`, `src/cloud-gates.mjs`, `src/cloud-state.mjs` |
| Seed refresh | In the job | First run on or after Monday 00:00 Bangkok | `scripts/refresh-seed-queue.mjs` |
| Collector (new, backfill) | In the job | Per run | `collector/collect.mjs` |
| Data service | In the job | Per run with captures | `scripts/data-service.mjs` |
| Publisher | In the job, Python with Pillow | Per run with captures | `publisher/` |
| Postgres | Service container `pgvector/pgvector:pg17`, filled from the dump, gone with the job | Per run | `db/` |
| State | B2 bucket `thai-ui-library-parin`, `state/` | Written per run | `src/cloud-state.mjs` |
| Image and library store | B2 bucket `thai-ui-library-parin`, `published/` | Written by upload | `src/storage.mjs` |
| Gallery | Vercel project `thai-ui-library` | Per page request | `gallery/`, `src/library-query.mjs` |
| Name lists | In the repository, built into the gallery | Changed by pull request | `data/names/`, `src/page-names.mjs`, `src/site-name.mjs` |
| Gallery deploy | Vercel, from the Git connection | A commit that changes what the gallery is built from | `gallery/vercel.json` |

The Mac's launchd jobs are stopped before the handover: the after-collector plist in `launchd/`, the collector jobs `collector/deploy.sh` renders under `~/thai-ui-library-collector/launchd/`, and their program `scripts/after-collector.mjs`. The code stays as the fallback. Its data service and publisher pins move together: `scripts/blur_worker.py` stops at import with an older publisher. The two sides must never publish at once: two databases would each drop the other's entries, so the writer marker below lets only one of them.

## The run

- **Writer.** `published/writer.json` names the one side allowed to replace `library.json`: `workflow`, `machine`, or `switching` while state moves between them (neither publishes). With no marker the live library's writer is the machine, and a trial's is the workflow. `handover` sets `workflow`, `resume-machine` sets `machine`. The workflow and the machine's data service each read it before they start and again right before `library.json` (the workflow also before every pointer write). While the workflow is the writer, `data-service run` and `upload` on the machine do nothing and exit 4, so its captures wait.
- **Changing the writer.** B2 has no conditional write, so the marker alone cannot stop a write that is already past its last read. Authority moves only once the old side has ended. `handover`, `give-back` and `resume-machine` hold the Postgres lock that the machine's data service holds for its whole run, and refuse when it is taken, so no upload from the machine is under way and two changes cannot run at once. `give-back` marks `switching` first and then refuses while GitHub lists any capture run as requested, waiting, pending, queued or in progress. A command can stop between those two steps, so `resume-machine`, and a `handover` that finds `switching`, ask GitHub again. A live `run` outside the workflow is refused, since that list would not show it.
- **Gate.** A run does nothing when the workflow is not the writer, new entries were published in the last 18 hours (a manual start can force it), when the repository is not public and its workflow runs this calendar month, CI included, add up to 1,600 minutes (every job attempt counts its own length rounded up, as GitHub bills it, so jobs side by side each count), when the bucket holds 9 GiB (every stored version counts), or before any state was handed over. The gate reads the repository's visibility on every run: GitHub's standard runners, which every job here uses, are free in a public repository, so there it counts no minutes and the summary says so; a private or internal repository is counted. A gate that cannot read the visibility, or count the minutes of a repository that is not public, fails the run. From 8 GB (8,000,000,000 bytes; the stop is 9 GiB) the gate also comments on issue #73 (marker `<!-- storage-warning -->`, at most once a day) and the run goes on until the 9 GiB stop; a failed comment changes nothing, and a trial never comments. Nothing is bought: the stop stays at 9 GiB, the free tier's limit. One run at a time (`concurrency`), and the job stops at 90 minutes.
- **Weekly search.** The first run of the week looks for new sites and Thai addresses (`scripts/refresh-seed-queue.mjs`): 6,000 domains from the Chrome list, 24 at once, the next one as soon as any of them ends. It runs with 32 threads for name lookups: with Node's own 4, a few slow lookups hold up the other probes until they time out. It has 15 minutes. Past that, it and every script it started are stopped before the capture begins, the queue stays as it was, and the next run searches again.
- **State.** `state/pointer.json` names the set that goes with the live `library.json` (by md5). A set is `database.dump`, `files.tar.gz` (queue, ledger, hard fails, quarantine, Thai-connection list, run records) and `manifest.json`. The sets of the newest 14 finished runs are kept; a set from a run that stopped part-way is removed by a later run.
- **Capture time.** With deepening on, a day's capture is 36 minutes (`CAPTURE_MINUTES`), one budget for the new sites and the backfill together, and one deepening run a day. Before it starts the run writes `state/capture-day.json` (the Bangkok day and the minutes it may use) and corrects it at the end, so a slot that failed to save its state still counts. A second slot of the same day captures nothing, and so does one with under 4 minutes left. The new-sites run (12 sites) takes what it needs; the rest, from 4 minutes up, goes to the backfill. A backfill visit with deepening on is capped at `SITE_BUDGET_MS` (25 minutes). Without deepening the run keeps its old split: new sites up to 40 minutes, then a backfill of 12, taking sites until the watchdog. Old sites are ordered least recently backfilled first, a page counts only with both sizes, and no day marker is written.
- **Time limits.** The run sets one end for the whole capture: `RUN_DEADLINE_AT` (epoch milliseconds, counted from when the capture starts), or `RUN_BUDGET_MIN` from the collector's own start when no end is given. Both collector runs count their time to it, so Chromium's start and the queue's setup come out of the budget. Without deepening a capture's 90 seconds count from its opened context. With deepening on, each capture's limit is the time left to the end (at most 90 seconds), and opening and closing its context come out of that limit. A page or retry starts only with its whole cost left: 200 seconds before a page, and 120 seconds for one capture (the capture, its context, and up to 10 seconds to close it), a retry's wait included. The robots.txt reads, the Thai-address search and a sitemap read take what is left of the visit's time. A visit that runs out keeps the pages it finished, and a Thai edition home page not finished is taken again with no strike. A visit cut short by the clock with no page is not an idle round. The watchdog (`WATCHDOG_AT`, the end plus 1 minute, counted from before the wait for the lock) catches a hang: a capture is admitted only with 120 seconds left, and a stop there keeps the sites it finished.
- **Hard stop.** A hard stop (watchdog or signal) shuts the workers out, closes the browser, and only then lets go of the lock. It writes no strike or quarantine, and what the stopped visit had taken is not saved, so its site is taken again. With deepening on, a shot the library did not take (ingest failed, its image is already held, or its file was missing) puts its page back as untaken, freeing only the addresses this run added in that size; a page with one size recorded stays. A host whose shot ingest failed is put back, and only then.
- **Deepening waits for the owner's recorded yes.** Adding pages to sites already in the library (the free 10 pages, reopening the sites the old limit closed, no share of the run's time) runs only when the repository variable `CAPTURE_DEEPEN` is `on`, which the crew sets once the captain has agreed to the first live run that writes in this way; a `tmp/capture-trial*` branch always runs it, under `trial/`. Until then a scheduled run does what it did before this change: new sites, then a backfill of 12 minutes in which a site gets 3 rounds and is then closed (`DEEPEN=off` in the collector). Before it is set, a test in `tests/kept-captures.test.mjs` runs the whole capture twice against a stand-in site, without deepening and then with it, the database carried between the runs by the saved dump: the second library keeps every page and Version of the first, adds the pages left, keeps the designed 404 as "404 Not Found" and lists no blank or error page. CI runs it on every pull request; elsewhere it needs `PG_CONTAINER` and `PUBLISHER_PYTHON`. The warning at 8 GB is not gated.
- **Sites at once.** The collector takes up to 3 sites at the same time (`SITE_CONCURRENCY`, 1 to 3, default 1, for a collector started directly; the workflow has no setting for it). One site's own pages are still taken one after the other with the pause between them. With others running, a site waits to start while less than 1,200 MiB of memory is available (`MIN_AVAILABLE_MIB`); alone, it always starts. The run record keeps `resources`: CPUs, memory in use at its peak, least available, peak CPU and peak load, sampled every 10 seconds, and the run's summary prints them with the most sites that were open at once. On a Mac, `os.freemem()` leaves out inactive memory, so a laptop needs `MIN_AVAILABLE_MIB` lowered to run sites together. The hosted run is paused at 1: `scripts/cloud-run.mjs` always passes 1 until a trial's summary shows the 2-core runner held 3 at once (the Mac took 3 at once 2.4 times faster, 2.0 GB at its peak). The hosted run also deepens one existing site a run, and only one run a day: a later run of the same Bangkok day captures nothing. With deepening off the collector is given no page time limit, and with it on no browser starts once the run's end has passed.
- **Downloads.** Backblaze caps a day's downloads (issue #84). The run counts what it reads from the bucket, by key, and prints it in its summary (`downloaded … MiB from the bucket`). A run reads `library.json` once (the data service is handed the copy the run already holds), the state set (database dump, files) and a few small markers once; it downloads no image.
- **Slots.** 07:07 comes just after Backblaze's daily caps reset at 00:00 GMT, so a publish refused the day before is tried while reads are open. A slot that starts after another one published within 18 hours does nothing.
- **Kept captures.** When a run has captured and then cannot publish, it packs the shots, the queue and the collector files without reading the bucket, and the workflow keeps them for 3 days as the artifact `kept-captures-<state set>.<run attempt>` (`src/kept-captures.mjs`). It keeps nothing when the repository's artifacts would pass 400 MB, 100 MB of which is for trials only, so a live and a trial run cannot take the same room, the captures leave 1 MB of each share free for the marks below, and each artifact is counted with the zip around it (GitHub Free includes 500 MB across the owner's private repositories, and only this repository's are counted), or when the refusal is one the same captures would meet again: too much loss, or most images not cut. The next run that loads the same state set publishes them instead of capturing, through the same data service, blocklist, loss, storage and writer checks. Once any run has saved a newer state they are no longer asked for, so they are never published twice or over newer entries. A run that cannot fetch the current state's captures fails before it captures. When publishing kept captures meets a refusal they would meet every time, the workflow uploads the mark `kept-rejected-<artifact id>` and later runs capture again. A mark is not uploaded when its share has no room for it; later runs then repeat the refusal until the captures expire. Only an artifact from the same branch of this repository is taken; a trial's captures and marks are named `trial-kept-…`.
- **Upload order.** Images, then the new state set, then `library.json`, then the pointer. A run that dies before `library.json` leaves the old library and the old pointer; its captures are published by a later run when it could keep them, and otherwise its sites are captured again. A run that dies after it is recovered by the next run, which adopts the newer set whose manifest names the live library.
- **Refusing to write.** The run stops with no new `library.json` and no new state when the live `library.json` goes with no saved set (something else published), when it changes while the run works (checked before the first upload, around saving the state and right before `library.json`; B2 has no conditional write, so this check and the writer marker are read right before each write), or when more than 2% of products or screens would disappear for a reason other than the blocklist.
- **A shot that cannot be recorded.** Its site's ledger entry goes back to what it was, so a later run captures the site again.
- **A broken runner.** When the new-sites capture takes nothing from five or more sites, or stops early with nothing, the run fails and saves nothing, so a network fault does not list every site as refusing.
- **Sites that refuse the runner.** A refusal or a third hard fail on GitHub puts the host in `state/needs-thai-connection.txt`, which later runs skip. It is not the permanent quarantine: those sites may answer a Thai connection. Nothing is done to get around a block.
- **Letting a host back in.** That list lives in the saved state, which no pull request can edit. After a fix to a refusal the collector got wrong, a line in `data/released-hosts.txt` names the host and the date on its list line. Each collector run takes such a line off before it chooses sites and clears the host's strikes, so the same run can take it as a new site. A host that refuses again later is listed under a later date and stays out: a release is used once.
- **Alert.** The last step runs even after a failure. When nothing new has been published for 48 hours it comments on issue #73, at most once a day. If GitHub runs nothing at all, nothing alerts. In a public repository GitHub turns the schedule off after 60 days with no activity in the repository, such as a push; turning the workflow back on in the Actions tab, or a change to its `cron` lines, starts it again.
- **Trial.** Only `main` reaches the live data. A push to `tmp/capture-trial*`, `tmp/capture-skip*` or `tmp/capture-drill*`, or a manual start of another branch, runs the same steps under `trial/` in the bucket with its own key (`B2_TRIAL_*` secrets), which reaches only that prefix. A skip branch runs only the gate. Only the drill branch fails on purpose and comments, under the trial's own marker; other trials post no alert. A Mac publisher older than this version does not leave the trial's room: before `trial-allowance`, either install this version where the Mac job runs it from, or stop that job until `trial/` is cleared. Both need the owner's permission.
- **Clearing a trial.** Nothing in the code stops a GitHub trial and a trial command on the Mac from filling the same share, so test them in separate windows. In the GitHub window run no trial command. Before the Mac window, disable the Capture workflow and wait until no capture run is unfinished; run one trial command at a time, and enable the workflow again only after the last has ended. To clear, close every way in first: delete the `tmp/capture-*` branches, start no trial command, wait until no capture run is unfinished and no trial command is still running, then delete the trial's B2 key. Next delete every version of every object under `trial/`, `state/allowance.json` last, because its removal gives the room back. Start a Mac publisher older than this version again only after a version listing of `trial/` is empty and the whole bucket measures under 9 GiB. If any of this cannot be confirmed, that publisher stays stopped, the allowance stays, and the owner is asked.

## Handover

Only one side writes at a time, so the order is: install this version of the data service where the machine's publisher job runs it from (an older one does not read the writer marker), stop the machine's jobs, hand the state over, merge, start the first run by hand. Run the handover on the machine that holds the capture data:

```bash
PG_CONTAINER=thai-ui-library-db-1 DATA_SERVICE_ENV_FILE=~/thai-ui-library-data/.env node scripts/cloud-run.mjs handover
```

It dumps the database, restores that dump into a database of its own, rebuilds `library.json` from it against the live listing and refuses if any entry would be lost, then saves the dump, queue and ledger as the first state set and makes the workflow the writer. A handover that fails leaves the writer as it was. `--dry-run` only checks. After an interrupted change of writer it also needs `GITHUB_TOKEN` and `GITHUB_REPOSITORY`, as `give-back` does. `--replace` starts again from this machine; once the workflow is the writer, `give-back` comes first.

### Going back to the machine

A run can fail after it replaced `library.json`, so the machine's old database must not be assumed current.

1. Disable the Capture workflow, and wait until none of its runs is queued or running.
2. Stop the writing and download the state that goes with the live library. It refuses while a capture run has not ended, and it stops if no saved set matches, which means something else published: find out what before going on. Neither side writes from here until step 4.

```bash
GITHUB_TOKEN=$(gh auth token) GITHUB_REPOSITORY=Parinno/thai-ui-library DATA_SERVICE_ENV_FILE=~/thai-ui-library-data/.env \
  node scripts/cloud-run.mjs give-back ~/capture-state
```

3. Back up the machine's database, queue and collector state, then restore the saved database, and from the saved files only the queue and the ledger. The rest of the collector's state belongs to the runner: its run records point at folders that no longer exist, and its refusals and strikes are not the machine's.

```bash
docker exec thai-ui-library-db-1 pg_dump -U thai_ui -d thai_ui --format=custom > ~/capture-state/before.dump
tar -czf ~/capture-state/before-files.tar.gz -C ~/thai-ui-library-data seed/queue.jsonl state
docker exec -i thai-ui-library-db-1 pg_restore -U thai_ui -d thai_ui --clean --if-exists --no-owner --exit-on-error < ~/capture-state/database.dump
tar -xzf ~/capture-state/files.tar.gz -C ~/thai-ui-library-data seed/queue.jsonl state/captured-hosts.json
```

4. Make the machine the writer. It first rebuilds the library from the restored database against the live one and refuses if any entry would be lost. It also sets the older staged `library.json` aside, which the data service would otherwise prefer to the live one.

```bash
PG_CONTAINER=thai-ui-library-db-1 PUBLISHED_STORE=~/thai-ui-library-data/published-sample \
  DATA_SERVICE_ENV_FILE=~/thai-ui-library-data/.env \
  GITHUB_TOKEN=$(gh auth token) GITHUB_REPOSITORY=Parinno/thai-ui-library node scripts/cloud-run.mjs resume-machine
```

5. Start the machine's jobs.

To return to the workflow afterwards, stop the jobs and run the handover again with `--replace`.

## Behaviour

### Capture

- A site keeps at most 30 pages, and one visit adds at most 10, at Desktop and Mobile. A visit takes the home page, then one page per page kind from the home page's links, then the empty pages, then other pages (`collector/page-chooser.mjs`).
- The empty pages are the site's own not-found page (asked for at `/this-page-does-not-exist`) and its empty cart, when the home page links to one. Both need `robots.txt` to allow them. They are kept as `not-found` and `empty-cart` and marked `emptyPage`, so a not-found page's 404 or 410 does not count as a block. A designed one may say very little; an empty page with no link at all, such as a server's bare error text, counts as a block. The library lists them as `404 Not Found` and `Empty cart`, whatever the site's own title.
- The other pages come from links on the home page, on pages kept in this visit and in the sitemap. Addresses that differ only in numbers, or in a folder of more than 25 names, are one shape: at most 2 of a shape are opened, spread across the site's sections. Sign-in, legal, file, cart and other-language addresses are left out. A link drawn inside an SVG, such as a clickable map, counts like any other link. An address the collector cannot read, such as a host with a typed space, is left out, and the visit goes on.
- Each page also keeps the words of the link that led to it, its menu words (`menu` in `results.json`; the first line of the link's text, a link in the header, menu or footer over one in the body). The home page keeps the names it gives its site, as `siteNames` in the site's `homeReading`: `og:site_name`, `application-name`, and the `name` and `alternateName` of its JSON-LD organisation or site. These are only read from pages and links the visit already has: they change neither which pages are chosen nor how many are opened. A page with no link text, such as one found in the sitemap, has no menu words.
- Before a shot at Desktop size the page's layout (its large blocks outside header, menu and footer) is compared with the pages kept. At 75% or more alike it is not shot (`shot: same-layout`). A page that left the site or asks to sign in is not shot either.
- A visit ends at its 10 pages, when the site is full, when no link is left, after 12 opened pages in a row with no new layout, or after 3 refusals in a row. A page served in full that names its CAPTCHA, such as a form, is passed over for good and is not a refusal. A new site's visit opens no more of the other pages after its share of the run's time, and after 3 minutes; with deepening on a backfill round has no such share. No page or site starts in the last 200 seconds of the run's end, as in Capture time. A site's shots join the run's results only when its visit is whole, so a checkpoint never holds half a visit.
- A page that sends the browser on after it has loaded is read where it lands.
- A home page under 200 characters that is a cover (a picture and one enter control, such as "เข้าสู่เว็บไซต์") is read from the page behind it, at both sizes: the control's link is followed, or a control with no address is pressed, once. It waits 3 s first, stays on the site's host and under its `robots.txt`, and never enters a sign-in page, an age gate or a challenge page. The page behind then is the home page: its text, links and shot, and the exclusion rule reads it. A control that fails any of these leaves the cover thin, as before. The 200-character limit is unchanged.
- A backfill opens the home URL in the ledger under that address's `robots.txt` and reads its links without taking another shot of the home page. If the recorded address does not answer, the backfill stops for that site. It does not try the queued domain or add `www.`. A ledger entry with no home URL still starts from the queue. A backfill takes only pages the site does not have. A host is complete when it is full (30 pages), or no link or no new layout was left (`closedBy`: `ceiling`, `no-links`, `no-new-layout`); otherwise a later backfill goes on, with no limit on how many. The free choice adds at most 10 pages to a site in all, counted from the depth it had when deepening began (`deepenFrom`), then closes it (`closedBy: free-allowance`). A site that takes no page in 3 backfills in a row, not counting a visit the clock cut short, is closed too (`closedBy: idle`), so a site that is down costs no more tries. Each backfill takes the sites with the fewest rounds first, so every site has a round before any has a second; in a round, the site with the most page slots left to try (`moreToTry`: per address shape, the tries left or its addresses, whichever is fewer; kept once the sitemap was read; unknown counts as many) goes first, then the one holding the fewest pages. With deepening on, a backfill round is bounded by its 10 pages (or the free pages the site has left, a page counting when either size was shot, as the library takes either), the site's 25 minutes and the run's end; it does not share the run's time among sites. The first backfill after this rule opens, once, the sites the old limit of 3 backfills had closed (an entry with `complete`, no `closedBy`, at least 3 backfills and under 30 pages: `reopenedOn`, `earlierBackfillRuns`, `deepenFrom`, rounds counted again from 0); a site closed earlier, by its first capture or first backfill, stays closed. A page whose address a kept shot already ended on, redirects included, or that was tried, is not opened again, whichever way the collector found it.
- Each page load has one 90 s time limit. A page past it is recorded with an error and the site goes on.
- A page whose final address the site already has at that size is not shot again (`shot: duplicate`). The ledger keeps those addresses.
- A page that scrolls inside a container instead of the document is grown to the container's height, only when the document itself does not scroll and the container is on screen, so parked menus stay closed.
- After a shot, each Section it would be cut into is checked. A blank one is at least 97% one colour with at most 0.2% ink (`src/blank-section.mjs`). If any is blank the page is shot once more after 5 s. A shot that is still wholly blank is deleted (`shot: blank`).
- A page whose own stylesheet did not load as CSS is not shot (`shot: css-failed`; `cssFailed` names the file and why): an error status other than 404 or 410, no connection, a non-CSS answer such as a security check page, or a block by the page's own Content-Security-Policy (`csp`). It is read as a refusal, `denied`, like a security check on the page itself: never retried, never worked around, and counted as a refusal. An own stylesheet that answers 404 or 410 is missing, the site's own mistake and not a refusal: it is listed in `cssMissing` on the page record and the page is shot as usual, as long as at least one other own stylesheet loaded as CSS. When every own stylesheet is missing, the page is not shot and `cssFailed` names the first one, so no bare HTML page is published. A stylesheet from another host failing does not count. Pages published earlier without CSS are hidden by a `hide` line in `data/site-editions.tsv` (rmutt.ac.th, gfmis.go.th and mof.go.th, which Imperva guards, and fsmartcapital.co.th, whose own policy blocks its stylesheets); no image file is deleted.
- After the last shot the page is read again. A shot of the browser's own error page or of Next.js's built-in error screen (`<html id="__next_error__">`, or its pages router's "Application error: a client-side exception has occurred") is deleted (`shot: load-error`; `loadError` says which), whatever the status: the screen can replace a page that read well when a script fails during the scroll or the shot. It is a transient failure. A new site's desktop home is loaded again up to twice, 10 s and then 30 s later, and then the site gets a strike; any other page counts as failed, so the site is not complete and a later backfill tries it again.
- Only one collector holds `state/capture-batch.lock` at a time. The workflow runs new, then backfill.
- A `robots.txt` that answers 5xx or gives no answer closes that address: no page is loaded from it. It counts as a transient hard fail (a strike), not a denial; a backfill host gets no strike. A missing `robots.txt` (4xx) allows everything. A security check page served as `robots.txt` (HTML with check words, as Imperva does) is no answer either: it closes the address like a 5xx. A security check drawn inside a frame counts as a refusal (`denied`), not thin content.
- The weekly refresh queues a site by its domain alone. When the collector starts from the queue and the domain gives no answer (no address, no connection, a bad certificate or a timeout), it asks `www.` of the same domain. If that answers, it uses that address and its `robots.txt` (`collector/site-address.mjs`). Any HTTP status is an answer, so a refusal or a server error on the domain never sends the collector to `www.`.
- Some sites have their Thai pages at another address. For a new site, the collector looks for one when the home page gives a 5xx, another 4xx that is not a refusal or no answer, and when a site outside `.th` opens in another language (under 10% Thai letters). It tries the address the seed refresh found the site at (`sourceAddress` in the queue line), then `th.<domain>`, and captures the site from the first that is a public Thai home page under that address's own `robots.txt`: in Thai, no login form on screen and at least 25 different links. A site whose `sourceAddress` starts with a bare number (`24431605434.`) was found through an advert. It counts as having no Thai address, because such sites answer at `th.` in machine translation. The Product and its shots keep the site's domain as their name. A refusal or a near-empty page at the home page never leads to another address.
- `data/site-editions.tsv` names sites whose library pages are not the page a Thai visitor gets, with the Thai address of each. The new-sites run takes those not yet captured from that address before the queue, ledger or no ledger, and from that address only: no `th.` or seed address stands in. The home page must be shot and in Thai on both desktop and mobile, also under `.th`; otherwise the site gets a strike (`not-thai`), nothing of it is ingested and a later run tries again. When the address has a query (`?lang=th`), each inner page is loaded after it in the same browser context, so a language kept in a cookie holds. The ledger entry records the address (`edition`), drops the pages it had before, and backfill leaves the site alone until then. A line with no address captures nothing; adding one later does. The new pages are all the collector can take, so an inner page may still be in another language.
- A site outside `.th` that opens in another language and has no such Thai address is not captured. It gets a strike (`not-thai`). A `.th` site may be in any language.
- The weekly refresh probes each site at its best-ranked address in the Chrome list. When it finds a Thai page there and the address is neither the domain nor `www.`, the address goes into the queue line as `sourceAddress`, also for a site already in the queue.
- When a site gives no answer at an address, the collector asks public DNS (1.1.1.1, then 8.8.8.8) about each silent name before it counts a strike (`collector/own-side-fault.mjs`). There is no strike when the computer's lookup failed but public DNS finds the name, or when public DNS cannot be reached either. The site is still not loaded, the run record says `no strike` and why, and a later day tries again. A name public DNS does not find, and a server that drops the connection while public DNS answers, still get the strike.
- The collector keeps each home page's title, description and first 6,000 characters of text in `results.json`, for the exclusion check.
- Every run writes a record to `state/runs/<runId>.json` with its status (`success`, `partial`, or a failure), counts, heartbeat, and free disk. Exit 2 means `partial` and is a normal outcome.

### Exclusion check

- Before any shot is recorded or cut, ingest judges each site on its domain and home page (`excludedReason` in `src/category-rules.mjs`) and skips every page of an adult, gambling or piracy site, with `excluded: <why>` in the run report. Gambling includes lottery result and tip sites, even those that take no bets; piracy includes football stream and replay sites. A capture folder without the home page text is judged on domain and title.
- A line in `data/seed/category-overrides.txt` decides instead of the rule: `excluded` drops the site, a category lets it in.
- The rule reads what the page says about itself. A site whose home page says nothing (a bare sign-in or forum page) is stopped only by `data/blocklist.txt`. A betting banner is a picture the rule cannot read, so a football site is caught when its title or description says it is a place to watch football (ดูบอล). The seed list builder applies the same rule to names.

### Publish

- The database is restored from the current state set and dumped into the next one. `pg_dump` and `pg_restore` run inside the service container so their version matches the server.
- Blank Sections are not listed. The blur step judges every image it writes and stores the answer in `section_check`, keyed by the public image key; `node scripts/check-blank-sections.mjs` judges the ones published before that. Publish leaves out each Version marked blank, and a Screen with no Version left. No image file is deleted: `UPDATE section_check SET blank = false` and the next publish lists it again. The rebuild check before a change of writer lists blank ones too, so hiding them is not read as a database that lost entries.
- Wrong pages are not listed. For a site in `data/site-editions.tsv`, publish leaves out every Version that was not captured from the address listed there: at once for a `hide` line, and for a `keep` line only once a Version from that address is in. The Product stays, with its name and category. No image file is deleted, and taking the line out lists the pages again. Sites hidden for good are on `data/blocklist.txt` instead. Sites change in the library at the next run that publishes, not when the file is merged.
- One publish removes at most 1.5% of the Versions already listed, wrong editions and blank Sections together, under the 2% shrink guard on the published store. `hide` sites go first, then `keep` sites, then blank Sections; the rest follow on later runs (`wrongEditionStillListed`, `blankStillListed` in the report).
- `library.json` is rebuilt from every Version in state `done`, and written minified. Ingest keeps the menu words and the home page's site names in each Version's `capture`; publish writes them as `pageMenu` on each Screen and `siteNames` (`ogSiteName`, `applicationName`, `jsonLdName`, `jsonLdAlternateName`) on each Product. Both are null for a capture that did not keep them, and a `library.json` without either field reads as before. A Screen is included when its full and public images are in the staging directory or already in the one `ListObjects` of `published/` (`storeHas` in `library-publish.mjs`). There is no per-file HEAD. Icons use that same listing.
- If the listing fails, publish writes nothing and upload does not run. Publish also writes nothing when any key named by the current library is neither in the listing nor in the staging directory (a partial listing must not shrink `library.json`), when a done Version's images are in neither place (those bytes would not be cut again), or when B2 has image objects but neither side has a `library.json`. A B2 cap or a wrong prefix cannot drop Screens from prod.
- Upload finishes only when every staged image key is in the listing. A failed upload or the storage guard fails the run.
- When the staging directory has no `library.json`, publish reads the current one from B2 with one GET. When the file is already there, that GET is skipped. The local file wins if both exist, because it may be a publish that has not uploaded yet.
- New Screen images are WebP at the cut tile's pixel size: the full image at quality 80, the public one (at most 720 px wide) at quality 75. Raw shots are JPEG at quality 85. Images published earlier stay `.jpg` and are not converted, so readers open both.
- Image keys are content hashes (`images/<variant>/<sha256>.<ext>`), so the same image is never stored twice. The staging directory only has to hold files written in this run. Images already on B2 stay there; upload never deletes an object.

### Deploy

- Vercel's CDN cache is separate for each deployment, so after a deploy every image is read from B2 again on its first request. A browser keeps the images it already has.
- `ignoreCommand` in `gallery/vercel.json` cancels the build when nothing under `gallery/`, `src/`, `data/names/` or `.vercelignore` (all that a build can see) changed since the last successful deployment of that branch. `.vercelignore` keeps `.git`, because Vercel applies that file before it runs the command. It builds on a branch's first deployment, on a redeploy of the same commit, and when the last deployed commit cannot be compared, such as one outside Vercel's 10-commit clone.
- Vercel installs with `npm ci` in `gallery/` (`installCommand` in `gallery/vercel.json`), from `gallery/package-lock.json`. The repository has no other lockfile for the gallery, so what Vercel builds is what CI and Dependabot update.
- A change made only in the Vercel project (an environment variable, say) is picked up by a redeploy with "Use project's Ignore Build Step" unchecked, or by the next commit that deploys.

### Upload and serve

- Credentials are GitHub Actions secrets: a key limited to this bucket (list, read, write, delete), and for trials a key limited to `trial/`. The capture job names each key in its own expression, one per branch: main reads `B2_KEY_ID` and `B2_APPLICATION_KEY`, every other branch reads the `B2_TRIAL_*` pair. A missing trial secret stays empty and never falls back to the live key, and the live key is selected only for a ref that matches `refs/heads/main`. The choice reads the ref string alone, and GitHub compares it without regard to letter case; it selects the values in the job's env and is not a permission boundary between branches. The capture workflow's env holds only the B2 secrets it names; `secrets[...]` is not indexed by name, so no other repository secret is set there. The capture and CI checkouts keep no credentials (`persist-credentials: false`); the agent's prepare and publish steps keep them, because they fetch and push the issue branch. Vercel uses `thai-ui-library-vercel-ro` (read only, `published/` only). The master key is never used by code and never goes to GitHub.
- Only images the bucket does not have are sent. `library.json` goes last, so the gallery never points at an image that is not there yet.
- Before sending, the upload checks bucket size (every stored version) plus new bytes, the state set included, against 9 GiB (the free tier is 10 GB and the account cap is $0). While `trial/state/allowance.json` exists, ended or not, every measure of the whole bucket (workflow and machine) counts `trial/` as holding its full 1 GB, from the same listing. A write a trial started may land at any later time, so only deleting every version under `trial/`, once no trial run is under way, gives the room back. A trial's key sees only `trial/`, so it checks `trial/` against 1 GB and writes only while an allowance holds: `trial-allowance`, run with the bucket's key, grants three days when the whole bucket has room for twice that. It writes the allowance already ended, then holds the machine's data service lock, refuses while any capture run is unfinished (it needs `GITHUB_TOKEN` and `GITHUB_REPOSITORY`), measures, and only then opens it; a refused first grant removes it. A trial asks its allowance again before every write, the writer marker included. Over the limit, nothing is sent and the error is in the run report.
- Upload never deletes an image. Pruning deletes old state sets, with every stored version of each file. One data-service run that has B2 configured makes one `ListObjects` of `published/` (one request per 1000 keys; the live store is a few hundred objects, so one request) and the existing whole-bucket version listing that enforces the storage guard. It does not HEAD or GET image objects. It GETs `library.json` (about 11 MB) only when the staging copy is missing. The S3 client uses one attempt, so a cap error is not repeated.
- The gallery does not list the bucket. `library.json` is about 11 MB. It is gzipped and stored in the Vercel Runtime Cache under keys that include its etag and a sha256 of the stored bytes, each piece under 2 MB. A warm process rechecks with `HeadObject` every five minutes and does not read or rewrite that cache entry when the etag matches. The body is downloaded only when the etag changed, or when the stored bytes do not match the hash. Copies of this module share one timer. A failed check keeps the previous text, or the newest saved copy when this process has none, and waits five minutes. A new publish shows up on the next request after that interval, about five minutes. Lists, grids and thumbnails read the 720 px public image (`images/public/`); the Screen page reads the full image (`images/full/`). On a list, only the first six cards ask for their thumbnail and product logo at once; the rest ask when they near the screen, because a list names hundreds. A product page asks for its header logo at once. A request the CDN or browser already holds reads nothing from B2. A successful image response is immutable and cached for a year at the browser and on Vercel's CDN (`Cache-Control`, `CDN-Cache-Control`, `Vercel-CDN-Cache-Control`). Image bytes are not stored in the Runtime Cache. A screen with no public file falls back to the full image. A B2 cap error is `no-store`, and this process pauses every image fetch for a minute. A missing image is remembered in the process for a minute; the HTTP response stays `no-store`.
- A gallery process that is not on Vercel (local `npm run dev` with `PUBLISHED_STORE_B2_PREFIX`) reads `library.json` from B2 the same way, and fetches each image once from `https://thai-ui-library.vercel.app/img/...` instead of from B2. A CDN hit does not spend B2. A 403 or 503 is returned once and not retried.
- The gallery loads nothing when a process starts, because the Runtime Cache can be reached only while a request is handled. The first request of a process loads the library, and every page waits for it (`openLibrary` in `gallery/lib/library.ts`), so a process that starts while B2 refuses reads still opens its pages from a saved copy.
- There are two saved copies, and the newer one is used. The Runtime Cache may lose its copy at any time: Vercel evicts entries when the cache is full, all projects of a Hobby team share that space, and a used-up monthly allotment pauses the cache. So each deployment also carries one. `npm run build` first runs `gallery/scripts/save-library.mjs`, which downloads `library.json` into the repository's `.vercel/cache/` when its etag differs from the copy already there. Vercel restores that folder before the next build, so a build that B2 refuses keeps the last copy. A production build with no copy at all fails, which leaves the live deployment in place; redeploy once B2 answers. A preview build goes on, and its pages answer 500 until B2 answers.
- The copy in a deployment is as old as its build. While B2 refuses and the Runtime Cache is empty, pages show the library as it was then, which can still list a site removed since. While the etag of that copy is current, a new process downloads nothing from B2.
- The MCP server, when the five `B2_*` settings are set, GETs `library.json` once at startup and HEADs it on the next tool call after five minutes, not on a timer. It does not download image bytes from B2. `get_section_image` fetches that same CDN URL, one request, and a failure is an error to the client with no retry. `PUBLISHED_STORE` is ignored in that mode. Without B2 settings it still reads a local folder.

### Names

- Product and page names are worked out by `src/library-query.mjs` each time it reads the library, so the gallery and the MCP server say the same thing and `library.json` is not rewritten. Links are built from ids, not names.
- The query service assigns untagged Website Sections to their page job when that job has at least 10 servable Sections across three Products. It counts both viewports before applying query filters. Jobs below the threshold and pages without a job remain untagged. Existing tagged Sections keep their Flavor. Home, About us and Article use `home-page`, `about-page` and `article-page`; their job names and Thai names come from `job` and `jobTh`.
- `pageName` says what a page is for: an English job (`Careers`, `News article`), then `: ` and the site's own words where the job alone does not say which page, or only those words when no job is sure. Its job comes from `data/names/pages.tsv`, else by rule. No two pages of a Product share a name. `library.json` keeps what was captured (the Product's own name, each page's `pageTitle`), and the query service names them when it reads.
- `data/names/sites.tsv` (domain, name) and `data/names/pages.tsv` (address, job, the site's own words) always win. A page keeps its listed name when a later publish gives it another title.
- A site or page with no line is named by rule from what the library holds: a page's address, title and menu words (`pageMenu`), and a site's product name, home page title and declared names (`siteNames`). A rule that is not sure shows the site's own words or the domain. No two pages of one Product share a name.
- `.vercelignore` uploads `data/names/` with the gallery, so a change to a list reaches the gallery with its deployment, not with a capture run.
- `node scripts/unlisted-names.mjs` prints the sites and pages that have no line yet.
- `node scripts/published-keys-missing.mjs <folder>` is a manual check, not a job: one listing of the B2 published prefix, then every image key in a local store folder that B2 does not hold. Exit 1 when any is missing.
- After each publish, the Capture run also writes the same list, with the library's md5 and time in its first line, as the artifact `unlisted-names-<run id>` (`UNLISTED_NAMES_FILE` in `scripts/cloud-run.mjs`). It is made from the library in memory, reads nothing more from B2, and a failure to write it is only noted in the run's summary. `docs/agents/weekly-names.md` reads it.

## Guards

| Guard | Rule |
|---|---|
| Disk | Collector refuses to start, or stops early, under `MIN_FREE_GB` (5 on the runner) |
| Lock | One workflow run at a time; one collector at a time; one data-service command at a time |
| Minutes | While the repository is not public, no run once its workflow runs have used 1,600 minutes in a month; no run when the visibility or the minutes cannot be read; a day's capture is 36 minutes |
| Memory | With sites running at once, the next site waits while under 1,200 MiB is available |
| Single writer | Only the side named in `published/writer.json` writes, and none when the state does not go with the live library |
| Shrinking library | No publish when more than 2% of entries would disappear beyond the blocklist |
| Empty Screens | A wholly blank shot is not kept, and blank Sections are not listed |
| Error screens | A shot of the browser's error page or Next.js's built-in error screen is not kept |
| Hung page | 90 s per page load |
| Bad host | A refusal or 3 hard fails puts a host on the runner's Thai-connection list; a line in `data/released-hosts.txt` with the date of its listing takes it off once |
| Unwanted content | Adult, gambling and piracy sites are skipped before cutting (the exclusion check) |
| Refusal unknown | An unreadable `robots.txt` closes the site |
| Image reads after a deploy | A commit that changes nothing the gallery is built from does not deploy, so the CDN keeps its images |
| Takedown | `data/blocklist.txt` hosts are never captured or published |
| Artifact cost | Captures are kept only while the repository's artifacts stay under 400 MB, and expire after 3 days |
| Wrong language | `data/site-editions.tsv` sites are listed only from their Thai address, or not at all |
| Storage warning | From 8 GB the gate comments on issue #73, once a day |
| Lint | Biome lints JavaScript and TypeScript (`biome.json`) and Ruff lints Python (`ruff.toml`) in the Lint job of `ci.yml`, on every change that installs dependencies. Only error-level findings fail it; the rules that fire only in the gallery's UI folders are warnings there. Formatting is not checked. A docs-only change skips it |
| CI jobs | `ci.yml` runs the scope step first, then the lint, workflow scanner, gallery, Python and Node test jobs in parallel. The Node tests run one job per group of `scripts/ci-test-groups.mjs`: `kept-captures`, `collector-page-choice`, `collector-concurrency`, and every other `tests/*.test.mjs` (`everything-else`), each with its own Postgres container. A new test file runs in `everything-else` with no edit. `Checks` is the one required status check: it fails when a job it needs failed or was cancelled, and a job the scope skipped counts as passing |
| Workflow files | `actionlint` and `zizmor` run on `.github/workflows` in the Workflow files job on every change, whatever the scope decided; an unpinned action, a dynamic `secrets[...]` index or an unsuppressed finding fails it. `zizmor` runs its default persona (the auditor persona, which shows more, is not the gate); each accepted exception sits inline with its reason |
| Storage cost | Writers stop at 9 GiB, counting every stored version and, while a trial allowance exists, the full share of `trial/`; a trial stops when `trial/` holds 1 GB, and needs an allowance that found room for it |
| Merge gate | A pull request merges into `main` only by squash, after the `Checks` status check passes and CodeQL has no alert at error or at high-or-higher security severity. The check is not strict, so a branch need not be up to date with `main`. A docs-only pull request still runs `Checks`: the install, lint, test and build steps skip, and the workflow scanners (actionlint and zizmor) still run and must pass, so it reports success only when they pass. The repository admin role may bypass the pull-request rules only, for an emergency merge while Actions is down |
| Drift check | `ci.yml` runs in full on `main` every Monday at 03:00 UTC, with no diff, so the unpinned Python ranges, Chromium and the pgvector image are tested without a change to the repository. Nothing alerts on a failure; it shows in the Actions runs of `main` |
| Security alerts | Dependabot alerts and security updates are on, and private vulnerability reporting is open. `codeql.yml` (advanced setup) scans actions, JavaScript/TypeScript and Python on every pull request, on pushes to `main` and weekly, on the standard runner |

## Monitoring

The alert step, and the workflow's run page, whose summary lists what each run did. `scripts/capture-health.mjs` runs daily on the Mac. It reads `published/writer.json` with the data service's key and judges the Mac jobs only while the machine is the writer. It is quiet while the workflow is, and reports when it cannot read the writer or a change of writer is unfinished.

## Open questions

- GitHub's terms limit hosted runners to work related to the repository's project. This run feeds the project's own site; GitHub could read it differently.
- When the queue runs out, newly found sites are still captured, and sites already held still receive pages: the free extra 10 pages once `CAPTURE_DEEPEN` is on, or the 3-round backfill until then. More pages per site (30 or 40) would need paid storage and is not built.

## Keeping this spec current

Any change to a job, schedule, path, guard, key, or step in the flow above updates this file in the same commit. See `AGENTS.md`.
