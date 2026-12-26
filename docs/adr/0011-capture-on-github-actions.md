# Capture runs on GitHub Actions

Status: accepted 2026-12-19. Replaces the part of ADR 0001 that puts capture and writing on the Mac. The rest of ADR 0001 stands, and so does ADR 0010. Its minute cost, and its reason for staying private, are replaced by ADR 0012.

The capture ran on one Mac through four launchd jobs. When that Mac restarted and its database stayed down, nothing was published for 19 days.

One GitHub Actions workflow on GitHub's own machines now does the whole daily line: load state, capture, filter, cut, upload. `SPEC.md` describes it.

- **State lives in B2**, under `state/`: a database dump and the queue and collector files, saved as a new set each run, with a pointer to the set that matches the live `library.json`. Postgres is a service container filled from the dump. Neon is still not used: the database is small and a dump adds no account.
- **One writer.** A marker in the bucket names the side allowed to publish, the workflow or the Mac, and each checks it before writing; the workflow also refuses when the live library was written by anyone else. Going back to the Mac moves the marker and restores the latest saved state there (`SPEC.md`). B2 has no conditional write, so the marker cannot work as a lock by itself: authority moves only after the old side has ended, which for the Mac is its data service's database lock and for GitHub is a run list with nothing unfinished.
- **Sites abroad.** Some Thai sites may not answer GitHub's machines. They go on a list that needs a Thai connection. Nothing is done to get around a block.
- **Cost.** The repository is private, so runs use the plan's included minutes. The workflow stops itself at 1,600 minutes a month, counted across all the repository's workflows, and at 9 GB of storage. Captures a run cannot publish are kept as an Actions artifact, inside the free artifact storage, for the next run.

Considered and not taken: a self-hosted runner on the Mac (keeps the dependency that failed), a public repository (exposes the code), a rented server (monthly cost), images in git (too large).

The plan required a trial from a temporary branch to capture at least 16 of 20 sites the Mac had captured. It captured 10: two refused, two failed and six were not finished in the time limit. The owner chose to move anyway, accepting that some sites are missed, at 12 sites a day instead of 15 to stay within the minute limit.
