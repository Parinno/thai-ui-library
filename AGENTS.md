# Thai UI Library

Reference library of Thai web and app UI, for agents (MCP) first and people second. Background from the first session is in `CONTEXT.md`.

## Spec

`SPEC.md` describes how capture reaches production: jobs, schedules, the data service, B2 upload, the gallery's read path, guards and monitoring. If you change any of these, update `SPEC.md` and its Mermaid flow in the same commit.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `Parinno/thai-ui-library`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Rules and what enforces them

When the operator corrects an agent, fix the mistake and add its rule here. A rule that comes back with nothing enforcing it gets fixed in code (a type, a private export, a test), not reworded.

| Rule | Enforced by |
|---|---|
| Gallery links: pass query values by name (`kindHref(kind, { category })`), never as a bare string. A `Device` is a string too. | `tsc`: `cd gallery && npm run typecheck`, and `next build` on every Vercel preview |
| Read a query-service error with `libraryErrorCode(error)`. The gallery bundles `src/library-query.mjs` twice, so `instanceof` misses errors from the other copy. | `LibraryError` is not exported (the import fails `tsc`), plus the two-copy test in `tests/library-query.test.mjs` |
| One test database per process (`thai_ui_test_<pid>`), owned by `tests/support/test-store.mjs`. Don't add another naming scheme. | The single helper. Every test uses it |
| QA and smoke scripts take their ids from the store they run on. Never hard-code a live-store id. They must run on `tests/fixtures/library`. | Judgment. The verify journeys and `scripts/mcp-smoke.mjs` run on the fixture |
| Prove gallery and MCP changes by driving them with the `verify` skill (`.claude/skills/verify/`), not by tests alone. | Judgment |
| A policy (image variants, blur, hosting, caps) is stated in its ADR and `SPEC.md`. Other current docs link to it. Dated logs and handoffs are history: leave them. | Judgment |
