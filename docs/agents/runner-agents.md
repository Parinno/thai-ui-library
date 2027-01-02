# Runner agents

One issue gets one GitHub-hosted `ubuntu-latest` VM (4 CPU, 16 GB) running Claude Code. The repository is public, so runner minutes are free. The workflow is `.github/workflows/agent.yml`.

## Flow

1. The orchestrator (the first mate in Infinitary, on the Mac) starts a run in one of three ways:
   - adds the `agent` label to an issue Parinno wrote;
   - Parinno comments `@claude ...` on an issue Parinno wrote;
   - dispatches the workflow: `gh workflow run agent.yml -f issue=<number>`.
2. GitHub starts a fresh VM. The first step stops the run unless the issue is Parinno's, and saves the issue and Parinno's comments to a file. The job then checks out the repository, installs what `ci.yml` installs, starts the same Postgres service and applies the schema and passes the service container id the dump and restore test needs (`PG_CONTAINER`, as `ci.yml` does), so the agent can run the whole suite.
3. The agent follows `AGENTS.md`, writes the failing test first, runs the tests, commits, and comments on the issue with the result and what it could not run. A workflow step then pushes the commits to `claude/issue-<N>` and records the result.
4. When a run finishes, the orchestrator is woken with a run id. A review crewmate opens the pull request, runs the full gate on the Mac and shows the merge card. The agent opens no pull request.

The VM is thrown away at the end. Nothing on it survives except the pushed branch, the issue comment and the Actions log.

## Branch

The branch is always `claude/issue-<N>`, and the workflow, not the model, decides where the work goes.

- A step before the agent creates it from `main`, or from the pushed branch on a retry, and tells the action to start from there (`base_branch`). Label and mention runs let the action make its own working branch on top of that point; a dispatch run stays on the prepared branch.
- The agent only commits. It cannot switch branches, and `git push` is denied, which also removes the action's own push helper in tag mode.
- After the agent, a workflow step pushes the run's commits to `claude/issue-<N>`, fast-forward only, only when the agent finished successfully and the run made new commits. The run's start point is recorded before the agent runs, so a later change to `main` does not matter. Work that is not built on that start point is not pushed and the step fails. A failed agent publishes nothing, even if it committed.

## From a finished run to a pull request

The completion event has a run id and an attempt number, and no issue number. GitHub reruns reuse the run id, so always read with `--attempt`. Map it back before opening anything:

1. `gh run view <run-id> --attempt <attempt> --json displayTitle,jobs`. The title reads `Agent on issue #<N>`. A run turned away at the trigger has a skipped job; open nothing.
2. Read the result from the log of the step named "Publish the issue branch and record the result" in that attempt, not from the run summary: the agent can write to the summary, and only that step's log lines are the workflow's own.
   `gh run view <run-id> --attempt <attempt> --log | awk -F'\t' '$2 == "Publish the issue branch and record the result" && $3 ~ /Z RESULT /'`
   The line reads: `RESULT issue=<N> branch=claude/issue-<N> before=<head or none> after=<head or none> pushed=<yes|no> reason=<why>`.
3. Open a pull request only when `pushed=yes`, and only after checking that the branch still points at the `after` head: `gh api repos/Parinno/thai-ui-library/git/ref/heads/claude/issue-<N> --jq .object.sha`. A different head means a later run moved the branch; map that run instead and review its commit. `pushed=no` means this attempt published nothing, even if the branch exists from an earlier run; the reason says whether the agent failed or made no commit. A missing line means the run stopped early; read the log.

To get a new completion notification for an issue, start a new run (label again or dispatch). Rerunning a finished run keeps its run id, so the attempt number is the only thing that tells the results apart.

The run's conclusion alone does not say whether new work was pushed, and a branch being ahead of `main` can be old work from an earlier run.

## Sign-in

The agent uses `CLAUDE_CODE_OAUTH_TOKEN`, a token from `claude setup-token` that draws on the Claude subscription, not an API key. Using it does not turn off paid usage credits on the account, so this workflow cannot promise a zero bill: before the first live run, confirm in the Claude account that paid usage is off.

Setup, split by who can do it:

- Only the owner can authorize Claude (`claude setup-token`) and type the token value.
- The crew prepares the GitHub secret form at `https://github.com/Parinno/thai-ui-library/settings/secrets/actions/new` (name `CLAUDE_CODE_OAUTH_TOKEN`). The owner pastes the value there, or runs `gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo Parinno/thai-ui-library` and pastes it at the prompt.
- After the owner saves it, the crew checks that the name appears in `gh secret list --repo Parinno/thai-ui-library`. The value is never read back.

The token lasts one year. Deleting the GitHub secret does not revoke a leaked token; revoke it in the Claude account.

## Limits

| Limit | Value |
| --- | --- |
| Jobs at once per GitHub Free account | 20 |
| Time per job | 60 minutes (`timeout-minutes`; GitHub's own cap is 6 hours) |
| Runs of one issue | 1 running and 1 waiting; a newer waiting run replaces the older one |
| Agents at once, set by the orchestrator | 3 |
| Turns per run | 80 (`--max-turns`) |
| Log and artifact life | up to 35 days |

The cap of 3 is not set in the workflow. GitHub can only queue per issue, so the orchestrator starts at most three runs at a time. The real limit is the Claude subscription, which the Infinitary crew also draws on.

The concurrency group is set on the job after the trigger check, so an event the workflow turns away cannot replace a run that is waiting.

The prompt tells the agent to say on the issue which tests it could not run; the review crewmate runs them on the Mac.

## Security

The repository is public, so Actions logs and artifacts are public, and issues and scraped pages can carry prompt injection.

- A run starts only when Parinno acted (labeled, commented or dispatched) and the issue is Parinno's. The first step checks the issue author again on every path, including a dispatch. The agent reads a file holding the issue and Parinno's comments; it is not given `gh issue view`, and `include_comments_by_actor: Parinno` filters what the action itself loads.
- `show_full_output` and `allow_fork_prs` stay at their defaults (off), so tool output stays out of the public log and fork pull requests are skipped.
- Push identity is the run's `GITHUB_TOKEN` with `contents: write`, `issues: write`, `pull-requests: read` and `actions: read`. That token cannot edit workflow files, and a push made with it starts no workflow, so the repository's B2 secrets stay out of reach. The cost is that Infinitary opens the pull request.
- Tools run in `acceptEdits` mode. It approves file edits inside the checkout, a few filesystem commands there (`mkdir`, `touch`, `rm`, `mv`, `cp`, `sed`) and the read-only tools; with no one to ask, any other command is refused. The action also adds its own tag-mode tools, such as updating its progress comment. The `--allowedTools` list names the test and build commands on top of that. This is a guard against slips, not a sandbox: the allowed commands (`node --test`, `python -m pytest`, `npm ci`, `npm run build`) run repository code with the job's token. The protection against a bad push is the token's scope and the repository ruleset, not this list.
- Repository settings: approval for fork pull request runs from all external contributors; secret scanning and push protection on; Dependabot alerts and security updates on; private vulnerability reporting on; CodeQL in `codeql.yml` (advanced setup, not default setup) analyses actions, JavaScript/TypeScript and Python on every pull request, on pushes to `main` and weekly, on the standard runner. Default setup is off, because it skips pull requests that change no analysed code, and the ruleset then has no result to read for a docs-only pull request. A ruleset on `main` blocks force pushes and deletion, requires a pull request merged by squash only, requires the `Checks` status check and no CodeQL alert at error or at high-or-higher security severity, and lets the repository admin role bypass the pull-request rules only, for an emergency merge while Actions is down. Merge commits and rebase merges are off, and a merged branch is deleted.

## Infinitary side

- Rule: when a run of `agent.yml` finishes, wake the first mate with the run id. The rule is saved after the trial, not with the workflow.
- The first mate maps the run to its issue as above, checks the issue comment, then starts a review crewmate on `claude/issue-<N>`.
- Do not label or dispatch a fourth issue while three runs are in progress.
- `agent` is the owner's direct start. `agent-queue` (the `ready-for-agent` role in `triage-labels.md`) waits for a free agent; nothing reads it until the factory workflow lands (ADR 0013).
