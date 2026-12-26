# Runner agents

One issue gets one GitHub-hosted `ubuntu-latest` VM (4 CPU, 16 GB) running Claude Code. The repository is public, so runner minutes are free. The workflow is `.github/workflows/agent.yml`.

## Flow

1. The orchestrator (the first mate in Infinitary, on the Mac) starts a run in one of three ways:
   - adds the `agent` label to an issue Parinno wrote;
   - Parinno comments `@claude ...` on an issue;
   - dispatches the workflow: `gh workflow run agent.yml -f issue=<number>`.
2. GitHub starts a fresh VM. It checks out the repository, installs the same things `ci.yml` installs, starts the same Postgres service and applies the schema, so the agent can run the whole suite.
3. The agent follows `AGENTS.md`, writes the failing test first, runs the tests, pushes only `claude/issue-<N>` and comments on the issue with the result and what it could not run.
4. The Infinitary rule "A workflow run finishes" on `agent.yml` wakes the orchestrator. A review crewmate opens the pull request, runs the full gate on the Mac (including the macOS-only tests the runner cannot run) and shows the merge card. The agent opens no pull request.

The VM is thrown away at the end. Nothing on it survives except the pushed branch, the issue comment and the Actions log.

## Sign-in

The agent uses `CLAUDE_CODE_OAUTH_TOKEN`, a token from `claude setup-token` that draws on the Claude subscription. No API key is used and nothing is billed per call. To set it:

```
claude setup-token
gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo Parinno/thai-ui-library
```

The token lasts one year. Deleting the GitHub secret does not revoke a leaked token; revoke it in the Claude account.

## Limits

| Limit | Value |
| --- | --- |
| Jobs at once per GitHub Free account | 20 |
| Time per job | 60 minutes (`timeout-minutes`; GitHub's own cap is 6 hours) |
| Runs of one issue at once | 1; a second run waits (`cancel-in-progress: false`) |
| Agents at once, set by the orchestrator | 3 |
| Turns per run | 80 (`--max-turns`) |
| Log and artifact life | up to 35 days |

The cap of 3 is not set in the workflow. GitHub can only queue per issue, so the orchestrator starts at most three runs at a time. The real limit is the Claude subscription, which the Infinitary crew also draws on.

The VM cannot run macOS-only tests. The prompt tells the agent to say on the issue which tests it could not run; the review crewmate runs them.

## Security

The repository is public, so Actions logs and artifacts are public, and issues and scraped pages can carry prompt injection.

- Only an issue written by Parinno, a comment by Parinno or a dispatch by Parinno starts a run (the job's `if`). `include_comments_by_actor: Parinno` means the agent reads no one else's comments.
- `show_full_output` and `allow_fork_prs` stay at their defaults (off), so tool output stays out of the public log and fork pull requests are skipped.
- Push identity is the run's `GITHUB_TOKEN` with `contents: write`, `issues: write`, `pull-requests: read` and `actions: read`. That token cannot edit workflow files, and a push made with it starts no workflow, so the repository's B2 secrets stay out of reach. The cost is that Infinitary opens the pull request.
- `--allowedTools` lists only file edits, the test and build commands, `git` for this branch and `gh` for this issue.
- Repository settings: approval for fork pull request runs from all external contributors; secret scanning and push protection on; a ruleset on `main` that blocks force pushes and deletion and requires a pull request.

## Infinitary side

- Rule: when a run of `agent.yml` finishes, wake the first mate with the run and the issue number.
- The first mate checks the issue comment, then starts a review crewmate on `claude/issue-<N>`.
- Do not label or dispatch a fourth issue while three runs are in progress.
- `agent` is the label name; `ready-for-agent` in `triage-labels.md` is separate and starts nothing.
