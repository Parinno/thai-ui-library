# Dependabot pull requests

Dependabot opens version updates for three ecosystems, set in `.github/dependabot.yml`:

- **npm** for `/` and `/gallery`, in one update entry. Each directory has its own `package-lock.json`, which CI and Vercel install from.
- **pip** for `/`, for `requirements.txt`.
- **github-actions** for `/`, for the SHA pins in `.github/workflows/`. Each pin keeps its `# vX.Y.Z` comment.

Each ecosystem opens at most one pull request for its minor and patch updates, once a month. A major update opens its own pull request. A new release waits three days before Dependabot proposes it. Commits start with `chore(deps)`.

Dependabot also opens security updates when an advisory lands. Those are not on this schedule and can come at any time.

## Review

1. **Checks.** `Checks` must pass. It runs the Node and Python tests, the gallery typecheck and build, and the workflow scanners. A Dependabot pull request gets the same run as any pull request.
2. **Vercel preview.** An npm pull request that changes `gallery/package-lock.json` must show a Vercel preview that builds. Vercel installs with `npm ci` from that lockfile.
3. **Diff.** A minor or patch pull request should change only the lockfiles, the manifest versions and the action pins. Read the release notes of any package that is not a dev tool, and of any action that changes behaviour.
4. **Major updates.** Read the changelog and the migration notes before anything else. If the update needs code changes, the crew makes them on the pull request's branch; otherwise the pull request merges as it is.
5. **Failures.** A failing check is diagnosed before anything else. Fix it on the branch, or comment `@dependabot rebase` and wait for Dependabot to rebuild it. Close a pull request only with a reason written on it, and use `@dependabot ignore this major version` (or the minor or patch equivalent) so the same update does not come back.

## Merge

Merging waits for the owner's click on the merge card. The crew shows the card once the checks pass and the review above is done. A merge is squash only, as `main`'s ruleset requires. Nothing merges on its own, and `@dependabot merge` is not used.

## Weekly run

`ci.yml` runs every Monday on `main` with no diff, so the unpinned Python ranges, Chromium and the pgvector image are tested even when no pull request changes them. A failing weekly run is not a Dependabot pull request: open an issue or a pull request for it, as for any other failure on `main`.
