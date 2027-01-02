# Triage labels

The skills speak in five canonical triage roles. This file maps each role to the label this repo's tracker uses, and lists the labels the factory adds. The tracker is GitHub Issues (see `issue-tracker.md` and `docs/adr/0013-github-issues-and-factory.md`).

| Role in mattpocock/skills | Label in our tracker | Meaning |
| ------------------------- | -------------------- | ------- |
| `needs-triage`            | `needs-triage`       | Owner needs to evaluate this issue |
| `needs-info`              | `needs-info`         | Waiting on the reporter for more information |
| `ready-for-agent`         | `agent-queue`        | Fully specified and approved by the owner; waits for a free agent |
| `ready-for-human`         | `ready-for-human`    | Needs a person to implement it |
| `wontfix`                 | `wontfix`            | Will not be actioned |

The `ready-for-agent` label still exists on GitHub for history, but new issues use `agent-queue`.

## Labels for agent work

| Label | Who adds it | Meaning |
| ----- | ----------- | ------- |
| `agent` | owner | Owner's direct start: run an agent on this issue. Owner-written issues only. Works today, through the Mac orchestrator. |
| `agent-queue` | owner, or the factory for an issue it opened | Waits for a free agent. Planned: the dispatch starts it only when the issue is open, has no open blocker and no `front-end` label, and its author is the owner, or the factory bot (`github-actions[bot]`) with the `factory` label. Until that lands, nothing reads it. |
| `agent-running` | factory | Planned: an agent run is working on this issue. |
| `agent-failed` | factory | Planned: a run ends without a pull request. Waits for the owner; the factory does not retry it. |
| `front-end` | owner or a triage | Front-end work. Never sent to an agent without the owner's word. |
| `factory` | factory workflow | Planned: an issue the factory opened, such as a health issue. Dispatch counts it as eligible only when the factory bot opened it; the label from anyone else does nothing. |

## Lifecycle

Today, the owner files and triages issues, and the Mac orchestrator runs the agent on the `agent` label and the Mac's review crewmate opens the pull request. The rest is the planned flow (ADR 0013):

1. An issue is filed with `needs-triage`.
2. The owner decides. Work for an agent gets `agent-queue`; front-end work gets `front-end` and waits for the owner's word; other outcomes get `needs-info`, `ready-for-human` or `wontfix`.
3. Planned: the dispatch workflow moves `agent-queue` to `agent-running` and starts the run, when the eligibility rule in the table above holds.
4. Planned: the review workflow opens the pull request, which names the issue. A run that ends without a pull request moves the issue to `agent-failed` through the dispatch and review workflows, and it waits for the owner. The failure workflow handles Capture, CI and CodeQL failures on `main`, not agent runs.
5. The owner merges the pull request on GitHub. The merge closes the issue.

`agent-failed` and `front-end` issues wait for the owner. Until the factory workflows land (ADR 0013), nothing moves an issue past `agent-queue` on its own.
