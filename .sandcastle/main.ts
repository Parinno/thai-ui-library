import { readFileSync } from "node:fs";
import { run, claudeCode } from "@ai-hero/sandcastle";
import { docker } from "@ai-hero/sandcastle/sandboxes/docker";

// Runs one task file through Claude Code in a Docker sandbox, on its own branch.
//   npm run sandcastle -- <task-name>
// reads .sandcastle/tasks/<task-name>.md and commits to sandcastle/<task-name>.
const taskName = process.argv[2];
if (!taskName) throw new Error("Usage: npm run sandcastle -- <task-name>");

const startedAt = Date.now();
const result = await run({
  agent: claudeCode("opus"),
  sandbox: docker(),
  branchStrategy: { type: "branch", branch: `sandcastle/${taskName}` },
  promptFile: "./.sandcastle/prompt.md",
  promptArgs: { TASK: readFileSync(`./.sandcastle/tasks/${taskName}.md`, "utf8") },
  hooks: {
    sandbox: { onSandboxReady: [{ command: "npm ci --no-audit --no-fund", timeoutMs: 600_000 }] },
  },
});

console.log(
  JSON.stringify(
    {
      branch: result.branch,
      commits: result.commits.map((c) => c.sha),
      completionSignal: result.completionSignal,
      minutes: Math.round((Date.now() - startedAt) / 6_000) / 10,
      iterations: result.iterations.map((i) => ({ stopReason: i.stopReason, sessionFilePath: i.sessionFilePath })),
      logFilePath: result.logFilePath,
      preservedWorktreePath: result.preservedWorktreePath,
    },
    null,
    2,
  ),
);
