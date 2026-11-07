# Backend and MCP readiness

2026-11-07 17:40 +07 (owner t59u). Branch `Parinno/data-service`, local commits only. Nothing merged, pushed, deployed, registered or signed up.

**Bottom line**

- **Local MCP: works.** A real MCP client (SDK v2) completes the handshake over stdio and gets public answers from the live published store: the original sample plus the 36 new Screens. The store was not written.
- **Hosted MCP: not set up.** It needs the approvals in #31: Fly.io, Neon, R2, and an auth decision.
- **Member access over MCP: not available.** It needs a caller identity and signed URLs (ADR 0005, proposed).

## What existed before this work (verified, not assumed)

| Branch / worktree | HEAD | MCP? |
|---|---|---|
| `main` (`~/thai-ui-library`) | `19d8ea4` | docs only (CONTEXT, ADR 0001 names an MCP server on Fly.io) |
| `Parinno/gallery-mvp` | `e4546fc` | `src/library-query.mjs`: the shared read-only query module ("the gallery and the MCP server both ask here"). **No MCP server** |
| `Parinno/data-service` | `72427e9` at start | none |
| `Parinno/collector-launchd` | `d352ef3` | none |
| ticket-14/15/16/17/18/26 branches | `2899dba` `3015481` `ecf26f8` `102febb` `cf47748` `b6fcf6d` | none |

Checked with `git grep -il mcp` and `modelcontextprotocol` over every local branch. I also checked for `.mcp.json` or other MCP config files and for any installed MCP SDK package; none exist. No MCP server was registered in any client config, and none was added. GitHub #24 (open), "Library query service + local MCP server", asks for the server. #8 (closed) fixed the tool names and the seven result fields.

## What was built

| File | What |
|---|---|
| `src/mcp-server.mjs` | Server: 5 tools and 1 resource template over the query module |
| `scripts/mcp-server.mjs` | stdio entry point |
| `scripts/mcp-smoke.mjs` | Real-client smoke against a published store; read only; prints a JSON evidence report |
| `tests/mcp-server.test.mjs` | 9 tests through a real client over stdio, on a scratch store |
| `docs/adr/0005-mcp-access.md` | Access decision: local = public; member is pending (proposed) |
| `package.json` | `@modelcontextprotocol/server` 2.4.0, `@modelcontextprotocol/client` 2.4.0, `zod` 4.6.7, all exact |

**Query contract kept.** The server imports gallery-mvp's `src/library-query.mjs` unmodified from a pinned copy, so the servable rule (blur `done`, not blocked, not `page-chrome`) and the public cap of 12 come from the same code the gallery runs. The pin is `~/thai-ui-library-data/tooling/library-query-e4546fc/src/library-query.mjs`, made with `git archive e4546fc`; its blob is `165f103`, identical to `e4546fc` and to the gallery-mvp worktree. Nothing was merged or cherry-picked, and the gallery-mvp worktree was not edited. If gallery-mvp changes the module, pin the new commit.

**SDK choice.** v2 (`@modelcontextprotocol/server` and `/client`) is the current stable line; the v1 `@modelcontextprotocol/sdk` README calls itself the maintenance line. 2.4.0 was published 2026-10-23. Over `initialize`, the server negotiates protocol versions `2025-11-25` (the latest) back to `2024-10-07`. I read the API from the installed package's type declarations.

## How it runs

| Property | State |
|---|---|
| Transport | stdio only. The client spawns `node scripts/mcp-server.mjs`. No port is opened (checked with `lsof`: no new listener) |
| Lifetime | Lives as long as the client keeps stdin open; exits when stdin closes (SDK behavior, tested) |
| Registration | None. Nothing was added to Claude Code, Codex or any other client config. No LaunchAgent, no routine |
| Auth | None needed: the process belongs to whoever starts it locally, and it only serves public data |
| Access | Fixed to `public` in the server. No tool takes `access`, a key, or a path. Input schemas are strict (`additionalProperties: false`), so `access: "member"` is refused with a validation error |
| Public limit | `search_screens` returns at most 12 results whatever `limit` or `offset` say; `total` is the full match count (the query module's contract) |
| Images | Only the public variant (720 px, watermarked, faces blurred), through `resolveImage({access: "public"})`. Served by the `get_screen_image` tool (image content) and the `thai-ui-library://images/public/{file}` resource. `listResources` is empty (no bulk listing) |
| Deny lists | Hosts in the blocklist or quarantine files are hidden at read time (query module's `isBlocked` hook), on top of publish removing blocklisted entries. Files: the main checkout's `data/blocklist.txt` and `data/quarantine.txt`, this repo's, and the collector's `~/thai-ui-library-data/state/quarantine.txt`. All are empty today |
| Live updates | `library.json` is re-read when its inode, size or mtime changes (the publisher renames a new file in place). Deny lists are re-read on every call. A publish or a block shows up on the next call with no restart (tested). **The gallery differs:** it keeps `library.json` for the life of its process |
| Writes | None. The server only reads the store |

**Tools** (all marked `readOnlyHint`):

| Tool | Inputs | Returns |
|---|---|---|
| `list_flavors` | — | `{flavors: [{id, name, nameTh, screenCount}]}`; no `page-chrome` |
| `list_products` | `category?` | `{products: [{id, name, domain, category, screenCount}]}` |
| `search_screens` | `text?`, `flavor?`, `product?`, `category?`, `viewport?` (`desktop`/`mobile`), `limit?` (≥1), `offset?` (≥0) | `{total, returned, results: [{id, flavor, product, viewport, capturedAt, imageUrl, thaiRatio}]}` |
| `get_screen` | `id` | the seven fields + `versions` (same fields) + `source` (page title, path, section n of m) + `size` |
| `get_screen_image` | `id`, `version?` | JPEG image content + `{id, version, imageUrl}` |

`find_similar` (#8, #25) is not built: it needs the embedder (#23).

## Smoke: real client against the live store

```sh
cd /Users/parin/orca/workspaces/thai-ui-library/data-service
node scripts/mcp-smoke.mjs                       # read only; env: PUBLISHED_STORE, LIBRARY_QUERY_MODULE, STORAGE_DIR
node --test tests/mcp-server.test.mjs            # scratch store; no DB
```

Evidence: `~/thai-ui-library-data/data-service/mcp-smoke-20261107T173249.json`. 258 ms end to end.

| Check | Result |
|---|---|
| First two client messages | `initialize`, `notifications/initialized` |
| Negotiated protocol | `2025-11-25`; server `thai-ui-library`; capabilities `tools`, `resources` |
| `tools/list` | the 5 tools above, all read-only and strict |
| Store holds | 213 Screens = 177 original + 36 from the data service; all 213 Versions `done`; 13 are `page-chrome` |
| `list_flavors` | 41 Flavors, counts sum to **200**; `untagged` 36 |
| `list_products` | 10 Products |
| `search_screens {limit:1000}` | total **200**, returned **12** |
| `{offset:6, limit:1000}` / `{offset:12, limit:5}` | returned 6 / 0 |
| `{flavor:"untagged", limit:1000}` | total **36** (all new Screens visible), returned 12 |
| `{text:"กองทุน"}` | total 69 |
| new Screen `settrade.com__fund-da8eb8e4__mobile__t0` | seven fields + versions/source/size; image 720 × 2372 JPEG; sha256 of the bytes equals its address and is its store public key; the resource returns the same bytes |
| original Screen `bblam.co.th__account__desktop__t0` | same checks pass; 720 × 1288 |
| widest image among the 12 search results | 720 px |
| Same queries in-process (the gallery's way) | public total 200, returned 12; `untagged` 36: identical |
| Store before = after | `library.json` sha256 `8d4c54dd…dd33`, 213 public + 213 full images, unchanged |

**Why 200 and not 213:** the 13 `page-chrome` Screens (footers, banners) are never servable by contract. That's the same in the gallery. Public answers stop at 12 per search; a member would see all 200, but member access isn't offered over MCP.

**Refusals, live store:**

| Attempt | Result |
|---|---|
| full-res key's hash as a public address | refused, -32602 "No servable image has that address" |
| `thai-ui-library://images/full/<sha>` | refused, -32602 resource not found |
| a private raw shot's hash (`storage/raw`) as a public address | refused |
| `..%2F..%2Flibrary.json`, `../../library.json` | refused |
| `file://…/library.json` | refused |
| `search_screens` / `get_screen` with `access: "member"`; `filePath` argument | refused: "Unrecognized key" input validation error |
| any `images/full` key in any result | none |
| a second server on the same live store with a temporary blocklist `settrade.com` and quarantine `set.or.th` | total 200 → 149, `untagged` 36 → 11, both Products gone, `get_screen` → `unknown_screen`, its image resource refused. The live lists were not touched |
| client closes | server process exited |

**Pending and failed Versions** don't exist in the live store, which is all `done`. They're covered on the scratch store instead, below.

**Tests (`tests/mcp-server.test.mjs`, 9/9)**, run on a scratch store holding 15 servable Screens plus one each of: pending, failed, page-chrome, blocked host, quarantined host, an orphan image, and a file outside the store. They cover:

- the handshake order;
- the cap at limits 1000 and 2³¹ and at large offsets;
- that none of the five hidden kinds appears in any tool, by search, by `get_screen` or by `get_screen_image`;
- refusal of client-supplied `access`, key or path arguments;
- the tool and the resource returning byte-identical images;
- 10 hostile resource URIs: full-res, pending, blocked, orphan, traversal plain and encoded, `file://`, an unknown hash;
- a hostile `library.json` entry (a symlink out of the store, or a `../` key) that still serves nothing;
- a publish and a block taking effect without a restart;
- the server exiting on close.

Each gate was disabled on purpose and its test failed:

- access forced to `member`: 3 tests failed;
- non-strict schemas: 2 failed;
- deny lists off: 4 failed;
- no reload: 1 failed;
- realpath check off: 1 failed.

The file-name pattern check is a second layer: with it removed, the realpath check and `resolveImage` still refuse, so no test fails. I removed a process-exit hook that I'd added for the same reason, because the SDK already exits on stdin EOF.

All other suites still pass: data-service, after-collector, run and storage, 21/21. `npm audit` reports one high-severity finding, in `sharp` (libvips). It was there before the MCP packages were added, and the data service doesn't load `sharp`.

## Unchanged

- Gallery `next-server` on :3140 (pid 41732): not touched, not restarted.
- Collector LaunchAgent (`not running`, never exited) and after-collector LaunchAgent (last exit 0, ticks continuing): not touched, repinned or rescheduled.
- Dev DB `thai_ui`: 59 Versions, 47 from the data service. Store: 213 Screens (177 original + 36 new).
- No capture was run. `dry-run-20261106` was not re-ingested.

## Approvals and what is still missing

| Item | Needs | Who |
|---|---|---|
| Use the server from Claude Code or another client on this Mac | Add it to that client's config (example below). That's a user-config change, so I didn't make it | Parin |
| Member access over MCP (full-res, uncapped) | ADR 0005 decision, a caller identity (MCP key or Clerk, #28), and signed image URLs from a hosted store | Parin |
| Hosted MCP that stays online while the Mac sleeps (ADR 0001) | #31: Fly.io app, Neon DB, R2 bucket, Streamable HTTP transport and auth. Accounts, possible cost | Parin's sign-off |
| `find_similar` | Embedder #23, then #25 | ticket work |
| Flavor names for new Screens (shown as `untagged`) | Tagger #20 (Batch API, paid, not allowed now) | Parin |
| Blocklist by Screen Version id plus audit log | #29. Today, blocking is by domain only | ticket work |
| Gallery showing the 36 new Screens | Restart :3140, or re-read `library.json` on mtime in `gallery/lib/library.ts` | Parin (frontend owner) |

To register the server locally, Parin can run this or put the same thing in a project `.mcp.json`; nothing was registered:

```sh
claude mcp add thai-ui-library -- node /Users/parin/orca/workspaces/thai-ui-library/data-service/scripts/mcp-server.mjs
```

Env names: `PUBLISHED_STORE`, `LIBRARY_QUERY_MODULE`, `BLOCKLIST`, `QUARANTINE` (comma-separated files). The smoke also reads `STORAGE_DIR`. No secrets are involved.

## Commits

- `3ae6295` Serve the published library to MCP clients over stdio, public access only
- `885fc9e` Add an MCP smoke client and propose the MCP access ADR
- (this doc and the log entry)
