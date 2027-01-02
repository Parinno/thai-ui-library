# GitHub Issues is the tracker, and GitHub Actions runs the factory

Status: accepted 2027-01-02. The decision is made now; its code lands in separate changes, one per rule. Until a change merges, the desktop rule it replaces keeps running. Nothing in this ADR is live yet except the tracker.

Work on this repository was tracked in a separate desktop app, and its rules ran on the Mac: a daily check, a fix after a failed run, the dispatch of agents, and the review of each agent's pull request. The Mac had to be on and awake for any of it, and the review's merge card lived only in that app. Each issue here already lives in GitHub Issues, and each run already lives in GitHub Actions (ADR 0011, `docs/agents/runner-agents.md`).

## Today (the Mac handoff, still in force)

- The desktop orchestrator starts an agent run from an `agent` label, an `@claude` comment or a dispatch of `agent.yml`, and only for the owner's issues (`docs/agents/runner-agents.md`).
- After a run, the Mac's review crewmate opens the pull request, runs the gate and shows the merge card.
- The Mac runs the daily check and the fix after a failed run.

## Decision (planned, built in parts)

- **Tracker.** GitHub Issues on this repository is the tracker of record, now. Labels carry the lifecycle in `docs/agents/triage-labels.md`.
- **Who queues and who starts.** The owner or the factory adds `agent-queue`. The factory's workflow may queue only the issues it opened itself, which carry the `factory` label. The dispatch starts a run only for an issue that is open, labelled `agent-queue`, has no open blocker and no `front-end` label, and meets one authorship rule: it is written by the owner, or it was opened by the repository's factory bot (`github-actions[bot]`) and carries the `factory` label. A `factory` label on an issue written by anyone else does not make it eligible. The owner's `agent` label starts a run directly, as today. The workflow uses dispatch only, never a comment. This loosens the owner-only rule that `docs/agents/runner-agents.md` states.
- **Factory.** GitHub Actions will dispatch queued agents, at most three at once; review each agent's pull request; handle a run that ends without a pull request; and report health. Four workflows take these in turn:
  - dispatch starts the queued runs;
  - review opens the pull request with the workflow's token, then starts CI and CodeQL itself and posts a Claude review;
  - failure handles Capture, CI and CodeQL failures on `main`;
  - health runs after each capture run, with a 9:30 backstop, and keeps a pinned health issue and a status file on a `factory-status` branch.
- **The desktop orchestrator** stops dispatching, reviewing and checking this repository. Each rule it has is paused on the day its replacement merges, so no failure gets two fixers.
- **Merging** stays the owner's click on GitHub. No workflow merges a pull request.
- **Status page.** A clickable preview of the status page is due after the health workflow. Its approval is separate from this ADR: the owner approves the page before it is built, as front-end work.

## Consequences

- Once the parts land, the Mac no longer has to be on for this repository's work.
- The merge card and the review that led to it move from the desktop app to the pull request on GitHub.
- The agent's Claude subscription token still draws on the subscription. Before the factory runs unattended, the owner confirms in the Claude account that paid usage is off; that confirmation is tracked outside this repository and needs the owner's sign-in.
- Nothing in this ADR costs money. Actions minutes on the public repository are free (ADR 0012).

## Not decided here

Whether checks run on a pull request opened with the workflow's own token when the checks are also started by dispatch. The review part trials this, with a draft-pull-request fallback if they do not.
