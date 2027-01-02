# GitHub Issues is the tracker, and GitHub Actions runs the factory

Status: accepted 2027-01-02. The decision is made now; its code lands in separate changes, one per rule. Until a change merges, the desktop rule it replaces keeps running.

Work on this repository was tracked in a separate desktop app, and its rules ran on the Mac: a daily check, a fix after a failed run, the dispatch of agents, and the review of each agent's pull request. The Mac had to be on and awake for any of it, and the review's merge card lived only in that app. Each issue here already lives in GitHub Issues, and each run already lives in GitHub Actions (ADR 0011, `docs/agents/runner-agents.md`).

## Decision

- **Tracker.** GitHub Issues on this repository is the tracker of record. Labels carry the lifecycle in `docs/agents/triage-labels.md`: `needs-triage`, `agent-queue`, `agent-running`, `agent-failed`, `front-end` and `factory`, with `agent` kept as the owner's direct start.
- **Factory.** GitHub Actions runs the work the Mac ran: it dispatches queued agents, reviews each agent's pull request, starts a fix when a run fails, and reports health. At most three agents run at once.
- **Who starts an agent.** The owner, and this repository's own workflow on the factory's template issues. Nobody else can start one. The workflow may start an agent only through dispatch, never on an issue that is not from the factory or the owner. This loosens the rule that only the owner starts an agent, which `docs/agents/runner-agents.md` states.
- **The desktop orchestrator** stops dispatching, reviewing and checking this repository. Each rule it has is paused on the day its replacement merges, so no failure gets two fixers.
- **Merging** stays the owner's click on GitHub. No workflow merges a pull request.
- **Observability.** A status page that shows factory health is planned as front-end work. It is not started and waits for the owner's word.

## Consequences

- The Mac no longer has to be on for this repository's work.
- The merge card and the review that led to it move from the desktop app to the pull request on GitHub.
- The agent's Claude subscription token still draws on the subscription, so the cost rule in `docs/agents/runner-agents.md` still applies: before the factory runs unattended, the owner confirms in the Claude account that paid usage is off.
- Nothing in this ADR costs money. Actions minutes on the public repository are free (ADR 0012).

## Not decided here

The trial that shows whether checks run on a pull request opened by the workflow's own token, and the fallback if they do not, are part of the review change, not this one.
