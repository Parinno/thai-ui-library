Stop `scripts/capture-health.mjs` flagging a backfill run that had nothing to do.

## The bug

The 07:00 backfill job (`MODE=backfill` in `collector/collect.mjs`) ends with status `empty` and exit code 3 when no host needs backfilling (`selected === 0`). That is the expected outcome once the backlog is drained, but `scripts/capture-health.mjs` reports it twice:

- `<runId>: ended empty`, because only `success` and `partial` count as ok statuses;
- `launchd collector-backfill: last exit code 3`, because only exit codes 0 and 2 count as ok for the collector jobs.

So the health check wakes a person on days when nothing is wrong. Capture-health reports #58, #62 and #63 on GitHub describe it.

## What should happen

- A run record with `mode: "backfill"` and `status: "empty"` is healthy: no line for it.
- A run record with `mode: "new"` and `status: "empty"` is still a problem (the queue has run out), reported as today.
- For launchd, exit code 3 is fine for `collector-backfill` and still a problem for `collector`. The other jobs keep their current rules.
- Every other check in the script behaves as before.

## Proof

Add `tests/capture-health.test.mjs` (Node's built-in `node:test`, like the other tests in `tests/`). It runs the script as a child process against temporary state directories (`COLLECTOR_STATE_DIR`, `DATA_SERVICE_STATE_DIR`) holding fake run records and an after-collector status file. Cover at least:

1. an empty backfill run → exit 1 and an "all well" line;
2. an empty new run → exit 0 and an `ended empty` line;
3. a failed backfill run → still flagged.

The tests must not depend on the machine they run on. Today the script calls the real `launchctl` for the real job labels, so on the owner's Mac a test would read live launchd state. Give the script a way to point its launchd lookup elsewhere (for example an env var for the label prefix, or one that turns the launchd check off) and use it in the tests. If you can, also cover the launchd exit-code rule through a fake `launchctl` on `PATH`.

`node --test tests/capture-health.test.mjs` must pass, and must fail on the code as it is now. Also run `node --test tests/launchd.test.mjs` and make sure it still passes.

Update the Monitoring section of `SPEC.md` so it states the new rule.
