# Thai UI Library verification map

This directory is the maintained source for verifying what users of the Thai UI Library see: people in the gallery, agents through the MCP server. Read this index before driving, then use the matching feature file as the recipe. Launch, doctor, evidence and cleanup are in `../SKILL.md`.

## Baseline preconditions

- Dependencies installed: `npm ci && (cd gallery && npm ci)`.
- Gallery started by this skill on the fixture store: `node .claude/skills/verify/scripts/gallery.mjs start`.
- `node .claude/skills/verify/scripts/gallery.mjs doctor` exits 0 and prints `serves store fixture`.
- Never drive a gallery this skill did not start, such as the user's `npm run dev` on port 3140.

## Driving conventions

- Every id, count and name below is from the fixture store (`tests/fixtures/library`). On prod (`--base`) or with `mcp-call.mjs --store live` the recipes still apply, but the ids and counts do not.
- Prefer ARIA roles and accessible names over CSS classes or DOM position.
- Gallery actions go through a journey run by `run-journey.mjs`. The ready-made journeys are in `../journeys/`.
- MCP actions go through `mcp-call.mjs`, one call per command.
- Nothing here writes to a store. If a check needs different data, build a store folder in `.verify/` and pass `--store <dir>`.

## Proof and skip reporting

- Capture the user action and the resulting state: a `step` before and after, and a `check` on what changed.
- Gallery proof is `report.json` with every check passing and no unexpected console or network errors, plus the step screenshots and ARIA trees.
- MCP proof is `result.json` with the request, the server log line naming the store, and the result. Images are checked by sha256 against their address.
- Name the feature file and sub-feature id with each run you report.
- Report an entry point you could not reach with the command you tried and what was missing. Don't report it as verified through another path.

## Features

- [Product browse](./product-browse.md): the Website Products list, category filter, a Product's month page and the Desktop/Mobile switch. Journey `product-browse.mjs`.
- [Patterns](./patterns.md): the patterns index, its live search, a pattern page and the header search. Journey `patterns.mjs`.
- [Screen viewer](./screen-viewer.md): one Section full size, its details, the `/img` door and the 404s for what must stay hidden. Journey `screen-viewer.mjs`.
- [MCP server](./mcp-server.md): the tools and image resources an agent uses, including the refusals. Driven with `mcp-call.mjs`.

Not mapped yet: Flows (`/<kind>/flows`, empty in the fixture), a Product's Patterns and Flows tabs, the month menu, About and Request removal (`/about`, `/takedown`), hosted mode reading from B2.
