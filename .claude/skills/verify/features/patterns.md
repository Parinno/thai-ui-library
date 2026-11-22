# Patterns

A visitor looks for a kind of screen (a pattern, called a Flavor in the data) by name: on the patterns index with a live search, or from the search box in the header on any other page. They then open a pattern to see every Section of it.

## Sub-features

- `patterns-index` lists patterns grouped by task at `/<kind>/patterns`, with counts.
- `patterns-live-search` narrows the index as you type, keeps the query in `?q=`, and `Clear` resets it.
- `patterns-page` lists a pattern's Sections by page at `/<kind>/patterns/<id>`.
- `patterns-header-search` submits the header box as a GET form to `/<kind>/patterns?q=`. Outside any Kind it searches Website.

## How to get to it (user POV)

- Choose `Patterns` in the `<Kind> sections` navigation.
- Type in the `Find a pattern` search box in the header, then press Enter. The header box is not shown on the patterns index itself.
- Type in the `Find a pattern` search box in the patterns index.
- Choose a pattern card, for example `Fund list`.

## Driving it with run-journey.mjs

Preconditions:

- Gallery healthy on the fixture store (doctor exits 0).

Run `node .claude/skills/verify/scripts/run-journey.mjs .claude/skills/verify/journeys/patterns.mjs` (add `--viewport mobile` for the phone layout). It covers:

- **Index.** `page.goto(base + '/website/patterns')`. The h1 is `Patterns`, with `2 patterns`, grouped under `Funds and markets` and `Other page types`.
- **Live search.** Fill `getByRole('main').getByRole('searchbox', { name: 'Find a pattern' })` with `fund`. The URL gets `q=fund` and the page says `1 of 2 patterns`. `Fund list` is shown and `Checkout` is gone.
- **Clear.** Click button `Clear`. `q` leaves the URL and `2 patterns` is back.
- **Pattern page.** Click `Fund list`. The URL is `/website/patterns/fund-list` and the h1 is `Fund list`. The first link in `list "Desktop pages"` is `/screens/example-bank.test__funds__desktop__t0`.
- **Header search.** On `/about`, fill `getByRole('banner').getByRole('searchbox', { name: 'Find a pattern' })` with `checkout` and press Enter. The URL is `/website/patterns?q=checkout` and `Checkout` is listed.

Proven passing on desktop and mobile on 2026-11-22.

## Gotchas

- Two search boxes share the name `Find a pattern`. Scope to `banner` or `main`, or the locator matches both on pages that show both.
- Live search updates the URL with `router.replace`. Wait for the URL, then assert on the text.
- `page-chrome` Sections (site headers and footers) are never shown as a pattern. The fixture's `example-bank.test__home__desktop__t0` is one, so Example Bank has 1 pattern, not 2.
