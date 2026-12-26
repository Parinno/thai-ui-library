# Runner agents

One issue gets one GitHub-hosted `ubuntu-latest` VM (4 CPU, 16 GB) running Claude Code. The repository is public, so runner minutes are free. The workflow is `.github/workflows/agent.yml`.

## Flow

1. The orchestrator (the first mate in Infinitary, on the Mac) starts a run in one of three ways:
   - adds the `agent` label to an issue Parinno wrote;
   - Parinno comments `@claude ...` on an issue Parinno wrote;
   - dispatches the workflow: `gh workflow run agent.yml -f issue=<number>`.
2. GitHub starts a fresh VM. The first step stops the run unless the issue is Parinno's, and saves the issue and Parinno's comments to a file. The job then checks out the repository, installs what `ci.yml` installs, starts the same Postgres service and applies the schema, so the agent can run the whole suite.
3. The agent follows `AGENTS.md`, writes the failing test first, runs the tests, pushes only `claude/issue-<N>` and comments on the issue with the result and what it could not run.
4. When a run finishes, the orchestrator is woken with a run id. A review crewmate opens the pull request, runs the full gate on the Mac (including the macOS-only tests the runner cannot run) and shows the merge card. The agent opens no pull request.

The VM is thrown away at the end. Nothing on it survives except the pushed branch, the issue comment and the Actions log.

## Branch

The branch is always `claude/issue-<N>`. A step before the agent creates it from `main`, or from the pushed branch on a retry, so a second run on the same issue continues the earlier work. The action's own branch naming is not used.

## From a finished run to a pull request

The completion event has a run id and no issue number. Map it back before opening anything:

1. `gh run view <run-id> --json displayTitle,conclusion,workflowName`. The title reads `Agent on issue #<N>`. A run turned away at the trigger shows `skipped`; open nothing.
2. Only when the conclusion is `success`: `gh api repos/Parinno/thai-ui-library/compare/main...claude/issue-<N> --jq .ahead_by`. Zero, or a missing branch, means the agent pushed nothing; open nothing and read the issue comment.
3. The run's summary names the branch head after the run. Open the pull request from that head only if it is ahead of `main`; a head that is unchanged from the previous run is old work.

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

The VM cannot run macOS-only tests. The prompt tells the agent to say on the issue which tests it could not run; the review crewmate runs them.

## Security

The repository is public, so Actions logs and artifacts are public, and issues and scraped pages can carry prompt injection.

- A run starts only when Parinno acted (labeled, commented or dispatched) and the issue is Parinno's. The first step checks the issue author again on every path, including a dispatch. The agent reads a file holding the issue and Parinno's comments; it is not given `gh issue view`, and `include_comments_by_actor: Parinno` filters what the action itself loads.
- `show_full_output` and `allow_fork_prs` stay at their defaults (off), so tool output stays out of the public log and fork pull requests are skipped.
- Push identity is the run's `GITHUB_TOKEN` with `contents: write`, `issues: write`, `pull-requests: read` and `actions: read`. That token cannot edit workflow files, and a push made with it starts no workflow, so the repository's B2 secrets stay out of reach. The cost is that Infinitary opens the pull request.
- Tools run in `acceptEdits` mode: file edits inside the checkout are allowed, and any command not in the `--allowedTools` list is refused because no one is there to approve it. That is a guard against slips, not a sandbox: the allowed commands (`node --test`, `python -m pytest`, `npm ci`, `npm run build`) run repository code with the job's token. The protection against a bad push is the token's scope and the repository ruleset, not this list.
- Repository settings: approval for fork pull request runs from all external contributors; secret scanning and push protection on; a ruleset on `main` that blocks force pushes and deletion and requires a pull request.

## Infinitary side

- Rule: when a run of `agent.yml` finishes, wake the first mate with the run id. The rule is saved after the trial, not with the workflow.
- The first mate maps the run to its issue as above, checks the issue comment, then starts a review crewmate on `claude/issue-<N>`.
- Do not label or dispatch a fourth issue while three runs are in progress.
- `agent` is the label name; `ready-for-agent` in `triage-labels.md` is separate and starts nothing.
