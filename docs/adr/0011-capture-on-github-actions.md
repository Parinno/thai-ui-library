# Capture runs on GitHub Actions

Status: accepted 2026-12-19. Replaces the part of ADR 0001 that puts capture and writing on the Mac. The rest of ADR 0001 stands, and so does ADR 0010.

The capture ran on one Mac through four launchd jobs. When that Mac restarted and its database stayed down, nothing was published for 19 days.

One GitHub Actions workflow on GitHub's own machines now does the whole daily line: load state, capture, filter, cut, upload. `SPEC.md` describes it.

- **State lives in B2**, under `state/`: a database dump and the queue and collector files, saved as a new set each run, with a pointer to the set that matches the live `library.json`. Postgres is a service container filled from the dump. Neon is still not used: the database is small and a dump adds no account.
- **One writer.** A marker in the bucket names the side allowed to publish, the workflow or the Mac, and each checks it before writing; the workflow also refuses when the live library was written by anyone else. Going back to the Mac moves the marker and restores the latest saved state there (`SPEC.md`). B2 has no conditional write, so the marker is read right before each write rather than held as a lock.
- **Sites abroad.** Some Thai sites may not answer GitHub's machines. They go on a list that needs a Thai connection. Nothing is done to get around a block.
- **Cost.** The repository is private, so runs use the plan's included minutes. The workflow stops itself at 1,600 minutes a month and 9 GB of storage.

Considered and not taken: a self-hosted runner on the Mac (keeps the dependency that failed), a public repository (exposes the code), a rented server (monthly cost), images in git (too large).

Before the switch, a trial from a temporary branch must capture at least 16 of 20 sites the Mac had captured. If it does not, the Mac keeps running.
