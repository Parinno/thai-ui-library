You are fixing one bug in this repo, unattended. Nobody will answer questions, so make reasonable calls and note them in the commit message.

Read `AGENTS.md`, `GLOSSARY.md` and `SPEC.md` before you change anything. If your change touches capture, schedules, the data service, uploads, guards or monitoring, update `SPEC.md` (and its Mermaid flow if the flow changes) in the same commit.

# Task

{{TASK}}

# Rules

- Write the test first and watch it fail for the right reason, then fix the code and watch it pass.
- There is no Postgres, B2 or network access to production here. Don't run `npm test` (it starts Postgres); run the single test files your task names with `node --test <file>`.
- Never read or write `~/thai-ui-library-data` or anything outside this repo.
- Keep the change to what the task asks. Plain English names, no comments that restate the code.
- Commit your work on the current branch with a message that says what changed and why. Do not push.

When the task is done and committed, output <promise>COMPLETE</promise>.
