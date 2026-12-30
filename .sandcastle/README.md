# Sandcastle

Runs one bug fix through Claude Code inside a Docker container, unattended, and leaves the commits on a `sandcastle/<task-name>` branch for review. Built on [Sandcastle](https://github.com/mattpocock/sandcastle).

## Run it

1. Start Docker: `colima start`.
2. Once per machine, add the agent's login: `cp .sandcastle/.env.example .sandcastle/.env`, run `claude setup-token`, and put the token in `CLAUDE_CODE_OAUTH_TOKEN`.
3. Once per machine, and after editing the Dockerfile: `npx sandcastle docker build-image`.
4. Write the task in `.sandcastle/tasks/<task-name>.md`: the bug, what should happen, and the test that proves it.
5. `npm run sandcastle -- <task-name>`, then review `sandcastle/<task-name>` and open a PR from it.

`prompt.md` holds the rules every task gets. The run log is in `.sandcastle/logs/`.

## Limits

- No Postgres in the sandbox, so a task must name test files that run without it. `npm test` starts Postgres and won't work.
- The container is Linux. No test is macOS-only any more (`tests/launchd.test.mjs` was deleted in 370144d), so the suite runs here as far as Postgres allows.
