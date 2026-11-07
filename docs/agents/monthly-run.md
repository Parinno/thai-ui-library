# Monthly run

`scripts/run.mjs` runs each stage (`seed` → `capture`) over every Product and records per-Product stage progress in the `run` table (`run.progress`: domain → stage → `done` | `failed`).

```sh
node scripts/run.mjs                              # every Product in data/seed/queue.jsonl
node scripts/run.mjs --only a.co.th,b.com         # just these domains
node scripts/run.mjs --stage capture              # one stage for every pending Product
```

- Starting again resumes the latest unfinished run from the current month (Bangkok time) with the same `--only`. An unfinished run from an earlier month is never resumed; a new run starts. Products with a stage already `done` or `failed` are skipped. A Product cut off mid-capture has its partial Screen Versions from that run deleted, then it is captured again.
- `--stage` leaves the run open. A run without `--stage` closes it (`finished_at`), and the next start begins a new run.
- To retry a failed Product after a run has closed, run it again with `--only`.

## launchd job

`launchd/com.thai-ui-library.monthly-run.plist` runs `scripts/monthly-run.sh` at 02:00 on the 1st of each month. The script starts Colima if it is stopped, then runs `npm run db:up` and the full run. The plist points at the main checkout (`/Users/parin/thai-ui-library`) and logs to `~/thai-ui-library-data/logs/monthly-run.log`.

It is not loaded. To load it:

```sh
mkdir -p ~/thai-ui-library-data/logs && cp ~/thai-ui-library/launchd/com.thai-ui-library.monthly-run.plist ~/Library/LaunchAgents/ && launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.thai-ui-library.monthly-run.plist
```

To unload it: `launchctl bootout gui/$(id -u)/com.thai-ui-library.monthly-run`.

If the Mac is asleep at 02:00 on the 1st, launchd starts the job on wake. A crashed run waits for the next start: run `scripts/monthly-run.sh` by hand to resume it sooner.
