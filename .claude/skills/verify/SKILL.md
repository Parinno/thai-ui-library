---
name: verify
description: Drive the Thai UI Library the way its users do, and capture proof. Covers the Next.js gallery (people, headless Chromium via Playwright) and the stdio MCP server (agents, a real MCP client). Use to prove a gallery page, route, image rule or MCP tool works after a change, before calling the work done.
---

# Verify the Thai UI Library

Two surfaces, both read-only over a published store (`library.json` + `images/`):

- **Gallery** (`gallery/`, Next.js): what people browse. Primary surface for UI changes.
- **MCP server** (`scripts/mcp-server.mjs`, stdio): what agents call. No port; each call starts and ends its own subprocess.

The capture pipeline (collector, data service, B2 upload) is not covered here. It writes to `~/thai-ui-library-data` and B2. Never run it to "get data" for a check. See `SPEC.md`.

All commands run from the repo root. Helpers are in `.claude/skills/verify/scripts/`. The feature map is in `features/README.md`.

## Stores

| `--store` | Folder | Use |
|---|---|---|
| `fixture` (default) | `tests/fixtures/library` | Committed, 7 Sections, 4 Products. Every journey and id in the feature map assumes it. |
| `live` (MCP only) | `~/thai-ui-library-data/published-sample` | The publisher's staging folder (ADR 0010): the real `library.json`, but images already on B2 are deleted from it, so most image calls answer `ENOENT`. Good for catalog and search checks only. It is the user's data: never write to it. Ids differ from the fixture. |
| a path | any folder with `library.json` | A store you built for the check. |

For real data in the gallery, drive prod read-only: `run-journey.mjs ... --base https://thai-ui-library.vercel.app`. The local gallery reads real data only from B2 with a key (`gallery/README.md`), and this skill does not set that up.

## Launch

First time in a checkout (installs, no network side effects beyond npm):

```
npm ci && (cd gallery && npm ci)
```

Gallery:

```
node .claude/skills/verify/scripts/gallery.mjs start [--store fixture|<dir>] [--port 3191]
```

It runs `next dev` from `gallery/` with `PUBLISHED_STORE` set (and `PUBLISHED_STORE_B2_PREFIX` removed: the gallery refuses both). It returns once `/website` renders its `<h1>Website</h1>` from the store, usually under 10 s. It prints `Ready: http://localhost:<port>`. State goes to `.verify/gallery.json` and the server log to `.verify/logs/gallery-<port>.log`.

No database, migrations or seed step: the gallery and MCP server read only the store folder. Postgres (`npm run db:up`) is for the data service and `npm test`, not for driving.

MCP server: nothing to launch. `mcp-call.mjs` starts `scripts/mcp-server.mjs` per call with this checkout's `src/library-query.mjs` (not the pinned copy in `~/thai-ui-library-data/tooling/`) and the repo's `data/blocklist.txt` and `data/quarantine.txt`.

## Doctor

Run this first, and again whenever anything looks off:

```
node .claude/skills/verify/scripts/gallery.mjs doctor
```

Read-only. Exit 0 and `Healthy` means: our process group is alive, the port is held by that group (not someone else's `npm run dev`), `/website` renders, and `/img/full/<key>` returns the store's bytes unchanged, which proves the server reads the store you asked for. Any `FAIL` line: stop, run `gallery.mjs stop`, start again.

## Isolation

- One gallery per checkout. `next dev` locks `gallery/.next`, so a second `start` in the same checkout, or the user's own `npm run dev` there, fails. `start` refuses when this skill's state file shows a live server.
- Another worktree can run its own gallery on another `--port`.
- Port 3140 is the user's `npm run dev` port. The default here is 3191. If `start` says the port is taken, pick another port. Never kill the owner.
- MCP calls are separate subprocesses and can run in parallel.

## Drive

### Gallery: journeys

```
node .claude/skills/verify/scripts/run-journey.mjs <journey.mjs> [--viewport desktop|mobile] [--base URL]
```

A journey is an ES module:

```js
export default async ({ page, base, step, check, allow, viewport }) => {
  await page.goto(`${base}/website/patterns`);
  await page.getByRole('main').getByRole('searchbox', { name: 'Find a pattern' }).fill('fund');
  await page.waitForURL(/[?&]q=fund/);
  check('narrows to 1 of 2', (await page.locator('main').textContent()).includes('1 of 2 patterns'));
  await step('search-fund'); // screenshot + ARIA tree
};
```

- `page` is a Playwright page (Chromium, `en-US`). Desktop is 1280×900. Mobile is 390×844 with touch.
- `check(name, ok, detail)` records PASS or FAIL. `step(name)` waits for network idle, then saves `NN-name.png` (full page) and `NN-name.aria.yml`.
- Console errors, page errors and any HTTP ≥ 400 fail the run unless the journey calls `allow(regex)` for a failure it causes on purpose, such as visiting a 404.
- Ready-made journeys are in `.claude/skills/verify/journeys/`, one per gallery feature. Put a one-off journey in `.verify/` (ignored by git), not the repo.
- `--base https://thai-ui-library.vercel.app` drives prod read-only. Fixture ids do not exist there.

Handles to use, all from the live ARIA tree:

| Where | Handle |
|---|---|
| Header search (every page but `/<kind>/patterns`) | `getByRole('banner').getByRole('searchbox', { name: 'Find a pattern' })`, a GET form to `/<kind>/patterns?q=` |
| Patterns page live search | `getByRole('main').getByRole('searchbox', { name: 'Find a pattern' })`, button `Clear` |
| Product Kind tabs | `getByRole('navigation', { name: 'Product kinds' })`: links `Website`, `Web App`, `Mobile App` |
| Kind sections | `navigation "<Kind> sections"`: `Products`, `Patterns`, `Flows` |
| Category filter | `getByRole('group', { name: 'Category' })` links, `?category=<id>` |
| Screen size | `getByRole('radiogroup', { name: 'Screen size' })` radios `Desktop` and `Mobile`, `?device=mobile` |
| Product page tabs | `navigation "<Product> views"`: `Pages`, `Patterns`, `Flows` |
| Sections of a page | `list "<page title>, sections in order"`, links `Section N of M` |
| Screen viewer | `img "<Pattern> Screen from <Product>, <device>"`, `complementary "About this Screen"`, link `Back to <Pattern>` |

Waiting: soft navigations change the URL before the list re-renders. After `waitForURL`, also wait on an element that must appear or leave (`locator.waitFor({ state: 'detached' })`) before counting.

### MCP server: one call at a time

```
node .claude/skills/verify/scripts/mcp-call.mjs --list
node .claude/skills/verify/scripts/mcp-call.mjs search_sections '{"text":"กองทุน"}'
node .claude/skills/verify/scripts/mcp-call.mjs get_section_image '{"id":"example-bank.test__funds__desktop__t0"}'
node .claude/skills/verify/scripts/mcp-call.mjs --resource thai-ui-library://images/full/<sha256>.jpg
node .claude/skills/verify/scripts/mcp-call.mjs --store live list_products '{"kind":"website"}'
```

It prints one JSON record on stdout: `request`, `serverLog`, `failed`, `result`. The evidence path goes to stderr, so pipe stdout only (`2>/dev/null | jq`). Images come back as `{ savedAs, bytes, sha256 }`. The file is in the evidence folder, and its sha256 must equal the file name in its `images/full/` address. Exit 1 when the tool or resource answers with an error. That is the expected result for a refusal check, so read `result` either way.

`scripts/mcp-smoke.mjs` is the broader read-only audit (handshake, every tool, image bytes, refusals, a temporary blocklist). Run it on the fixture: `PUBLISHED_STORE=$PWD/tests/fixtures/library LIBRARY_QUERY_MODULE=$PWD/src/library-query.mjs node scripts/mcp-smoke.mjs`. On `live` it stops at the first missing image (see above).

## Evidence

Everything lands in `.verify/evidence/<UTC stamp>-<name>/` (ignored by git):

- journeys: `report.json` (checks, steps with URLs, unexpected console and network errors, allowed ones), plus a `.png` and `.aria.yml` per step, and `crash.png` if the journey threw
- MCP: `result.json` plus any image blobs

Proof standards:

- Go through the user's path: click the link, type in the search box, call the tool through an MCP client. Don't jump straight to a deep URL or call `src/library-query.mjs` directly. A deep URL is fine for checking a route's own response (404s, `/img`).
- Capture the action and the state it leads to: a `step` before and after, and a `check` on the visible result (counts, headings, `aria-checked`), not just a final screenshot.
- Check the side effect the user depends on, not just the page: the image decodes (`naturalWidth > 0`), `/img/full` bytes match the store, an MCP image's sha256 matches its address.
- Check what must stay hidden, too: blocklisted hosts, Versions not `done` and `page-chrome` Sections (ADR 0004). The gallery serves `images/public` for lists, but the MCP server refuses it (ADRs 0005, 0008).
- No mocks. Both surfaces read a real store folder. To test an edge case, build a small store folder in `.verify/` and pass `--store <dir>`.
- When a check fails because the app is wrong, leave the check as it is and report the failure. Don't loosen it until it passes.

## Cleanup

```
node .claude/skills/verify/scripts/gallery.mjs stop
```

It kills only the process group that `start` recorded (SIGTERM, then SIGKILL after 10 s), confirms the port is free and removes `.verify/gallery.json`. It never kills by name or port alone. Logs (`.verify/logs/`) and evidence (`.verify/evidence/`) stay. Run `stop` after every run, failed ones included. MCP calls clean up after themselves: the server exits when the client closes stdin.

To clear old evidence, the user decides: `rm -rf .verify/evidence/<run>`.
