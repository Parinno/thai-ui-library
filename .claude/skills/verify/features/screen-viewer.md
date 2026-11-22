# Screen viewer

A visitor opens one Section full size at `/screens/<id>`, reads where it came from, and goes back to the list they came from. Images reach the browser only through `/img/<variant>/<sha256>.jpg`: `public` (720 px) for lists and grids, `full` for the viewer. Anything the library must not show is a 404.

## Sub-features

- `viewer-open` shows the Section image, the pattern heading and an `About this Screen` panel (Product, Page, Size, Captured, Thai text).
- `viewer-back` returns to the list the visitor came from, scrolled to this Section (`#s-<id>`).
- `viewer-steps` steps to the previous or next Section of the list with the arrow keys.
- `viewer-img-door` serves `/img/full/<file>` and `/img/public/<file>` for shown Versions only. Everything else under `/img` is a 404, even when the file is on disk (`gallery/README.md`).
- `viewer-hidden` gives a 404 for an unknown id and for a Section with no `done` Version.

## How to get to it (user POV)

- Choose a Section link on a pattern page (`list "Desktop pages"`) or on a Product page (`Section N of M`).
- Press ArrowLeft or ArrowRight in the viewer when the list has more than one Section.
- Choose `Back to <pattern>`.

## Driving it with run-journey.mjs

Preconditions:

- Gallery healthy on the fixture store (doctor exits 0).

Run `node .claude/skills/verify/scripts/run-journey.mjs .claude/skills/verify/journeys/screen-viewer.mjs`. It covers:

- **Open from a pattern.** From `/website/patterns/fund-list`, click the first link in `list "Desktop pages"`. The URL is `/screens/example-bank.test__funds__desktop__t0` and the h1 is `Fund list`.
- **Image and details.** `img "Fund list Screen from Example Bank, desktop"` decodes with `naturalWidth > 0`. `complementary "About this Screen"` contains `Example Bank`, `Desktop`, `1 October 2026` and `70%`.
- **Image door.** `GET /img/full/8cfb7fb2….jpg` returns 200 `image/jpeg`, and so does `GET /img/public/a7bd5bd1….jpg` (the same Version's 720 px file). `GET /img/public/eb664faa….jpg` must return 404. It is the file of the `page-chrome` Section `example-bank.test__home__desktop__t0`, which is on disk but never shown.
- **Back.** Click `Back to Fund list`. The URL is `/website/patterns/fund-list#s-example-bank.test__funds__desktop__t0`.
- **Hidden.** `/screens/nope` and `/screens/example-hidden.test__a__desktop__t0` both return 404, titled `Page not found`. The journey allows these 404s.

## Gotchas

- The gallery serves `images/public` (since PR #38), but the MCP server refuses the same address. Check each surface against its own rule.
- `viewer-steps` can't be shown on the fixture: no list there holds two Sections. Drive it read-only on prod (`--base https://thai-ui-library.vercel.app`) from a pattern with several Sections.
- The `<img>` may go through Next's image optimiser (`/_next/image?url=/img/full/...`). Check the decoded image, not the `src` string.
- Visiting a 404 logs `Failed to load resource` in the console. Call `allow()` for it, or the run fails on the console error even when every check passes.
