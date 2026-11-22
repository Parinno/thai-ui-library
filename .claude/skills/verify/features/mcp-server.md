# MCP server

An agent connects to the library over stdio and asks for patterns, Products, Sections, Screens and Flows, then fetches full-resolution images as tool results or `thai-ui-library://` resources. Everything is read-only. Hosts that are blocked or quarantined, Versions that are not `done`, and the 720 px variant are never served.

## Sub-features

- `mcp-catalog`: `list_flavors`, `list_products` (`kind`, `category`), `list_screens`, `list_flows`.
- `mcp-search`: `search_sections` with `text`, `flavor`, `product`, `category`, `kind`, `month`, `viewport`, `limit`, `offset`.
- `mcp-get`: `get_section`, `get_screen`, `get_flow` by id.
- `mcp-image`: `get_section_image` returns the full JPEG. The `imageUrl` resource returns the same bytes.
- `mcp-refuse`: unknown ids, the `images/public` address, path traversal and Sections with no `done` Version are errors.

## How to get to it (user POV)

- An MCP client starts `node scripts/mcp-server.mjs` with `PUBLISHED_STORE` set and calls tools by name.
- Resources are read by the `thai-ui-library://images/full/<sha256>.jpg` and `thai-ui-library://images/icons/<file>` addresses found in tool results.

## Driving it with mcp-call.mjs

Preconditions:

- Root `node_modules` installed. No gallery is needed.

- **List.** Run `node .claude/skills/verify/scripts/mcp-call.mjs --list`. Exit 0. The result lists 9 read-only tools and the image resource templates. `serverLog` names the fixture store and `7 Sections`.
- **Search.** Run `mcp-call.mjs search_sections '{"text":"กองทุน"}'`. Exit 0. `structuredContent.total` is 2 (the desktop and mobile `fund-list` Sections of `example-bank.test`), and every `imageUrl` starts with `thai-ui-library://images/full/`.
- **Image.** Run `mcp-call.mjs get_section_image '{"id":"example-bank.test__funds__desktop__t0"}'`. Exit 0. The image part is `image/jpeg`, and its `sha256` is `8cfb7fb27823dc10280946981efc3d8e2a17339ecf7507a999fb2a9b36ab735c`, the same as its address.
- **Resource.** Run `mcp-call.mjs --resource thai-ui-library://images/full/8cfb7fb27823dc10280946981efc3d8e2a17339ecf7507a999fb2a9b36ab735c.jpg`. Exit 0, with the same sha256.
- **Refusals.** Each of these exits 1 with the error in `result`:
  - `mcp-call.mjs --resource thai-ui-library://images/public/a7bd5bd116536e8b7b63288ed67f90232117fd806bfbc2d0617014f59d7e9076.jpg` gives `-32602 No servable image has that address`.
  - `mcp-call.mjs get_section '{"id":"example-hidden.test__a__desktop__t0"}'` gives `unknown_section`.
  - `mcp-call.mjs search_sections '{"limit":0}'` gives `Input validation error: ... limit: Too small`.

## Gotchas

- The server has two modes (ADR 0010). With the five `B2_*` settings it reads `library.json` from B2 and images from the prod CDN. Without them it reads `PUBLISHED_STORE`. `mcp-call.mjs` passes no `B2_*` settings, so it always drives the local-folder mode. A B2-mode change needs its own check with the read-only key (`thai-ui-library-vercel-ro`), never the data service's write key.
- `mcp-call.mjs` loads this checkout's `src/library-query.mjs`. Production's launchd setup loads the pinned copy in `~/thai-ui-library-data/tooling/library-query-<sha>/`. A change to the query service only reaches agents after that pin moves.
- The evidence path is printed on stderr. Use `2>/dev/null | jq`, or jq fails to parse the merged output.
- `scripts/mcp-smoke.mjs` runs on the fixture (command in `SKILL.md`). On `live` it crashes reading an image the staging folder no longer has.
- Deny lists come from the repo's `data/blocklist.txt` and `data/quarantine.txt`. The production server also reads the main checkout's lists and `~/thai-ui-library-data/state/quarantine.txt`, so a host can be hidden in production and still shown here.
