# Thai UI Library

Reference library of Thai web and app UI, for agents (MCP) first and people second. Background from the first session is in `CONTEXT.md`.

## Spec

`SPEC.md` describes how capture reaches production: jobs, schedules, the data service, B2 upload, the gallery's read path, guards and monitoring. If you change any of these, update `SPEC.md` and its Mermaid flow in the same commit.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `Parinno/thai-ui-library`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default labels: `needs-triage`, `needs-info`, `agent-queue` (the ready-for-agent role), `ready-for-human`, `wontfix`, plus the factory's `agent`, `agent-running`, `agent-failed`, `front-end` and `factory`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Runner agents

One issue per GitHub-hosted VM, started by the `agent` label, an `@claude` comment or a dispatch of `agent.yml`, only for issues and comments the owner wrote. See `docs/agents/runner-agents.md`.
