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

## Labels the factory uses

| Label | Who adds it | Meaning |
| ----- | ----------- | ------- |
| `agent` | owner | Owner's direct start: run an agent on this issue. Owner-written issues only. |
| `agent-queue` | owner, or the owner's triage | Waits for a free agent. The factory starts it when one of the three slots is free. |
| `agent-running` | factory | An agent run is working on this issue. |
| `agent-failed` | factory | A run failed. Waits for the owner; the factory does not retry it. |
| `front-end` | owner or a triage | Front-end work. Never sent to an agent without the owner's word. |
| `factory` | factory workflow | Opened by a factory workflow, such as a health issue. |

## Lifecycle

1. An issue is filed with `needs-triage`.
2. The owner decides. Work for an agent gets `agent-queue`; front-end work gets `front-end` and waits for the owner's word; other outcomes get `needs-info`, `ready-for-human` or `wontfix`.
3. The factory moves `agent-queue` to `agent-running` and dispatches the run.
4. The run opens a pull request that links the issue. If the run fails, the issue moves to `agent-failed` and waits for the owner.
5. The owner merges the pull request on GitHub. The merge closes the issue.

`agent-failed` and `front-end` issues wait for the owner. Until the factory workflows land (ADR 0013), nothing moves an issue past `agent-queue` on its own.
