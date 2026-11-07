# Design — Thai UI Library gallery

The design system for every gallery page. Read it before changing a page; amend it here when the
system needs to grow, rather than overriding it on one page. Tokens live in `app/globals.css` `:root`.

## Genre
modern-minimal, used as a utilitarian reference workbench. The captured Screens are the only colour
and the only imagery; the interface around them stays neutral and quiet.

## Audience and job
UX designers looking for how Thai products handle a kind of page: find it, compare examples side by
side, then inspect one closely.

## Device mode
The gallery shows one device at a time, so like is compared with like. Mobile is the default and
needs nothing in the address; Desktop is `?device=desktop`, carried by every gallery link (header,
cards, pager, Back, search). A Mobile/Desktop switch sits in the header on every page. Lists, counts,
previews and Previous/Next hold only that device; there is no "All" and no mixed list. On a Screen
the switch goes to the same captured page on the other device, or to that device's list. A list with
nothing on the device says so and offers the other device with its count.

## Page shapes
- Home: Ecosystem Index. One positioning line with the device's counts, then page types by task
  (six tiles: a real preview from the task's biggest page type, its counts on the device, the first
  page types in it), each opening its section of the index, then the product list. No marketing hero,
  no call-to-action buttons, no Screen rail repeating the products.
- Tasks: presentation-only groups read from the existing page-type ids (`lib/page-type-groups.ts`):
  Whole pages · Funds and markets · News and media · Banners and promotions · Menus and guides ·
  Company and documents. Labels are not changed; an unlisted type lands in Other page types; capture
  problems keep their own section. Browse order: mode → task → page type → product → Screen.
- Page types (/flavors): Catalogue by task. Heading with the count, one search field across every type,
  a row of task links, then one section per task (equal cards in the device's frame). Searching hides
  empty sections and the task row.
- A page type's results (/flavors/[id]), product (/products/[id]): Catalogue. Equal cards in one grid in
  the device's frame; a Product filter narrows a page type's list. On phones a filter or task row is one
  line that scrolls sideways and fades over its last 2rem (the row ends with that much padding, so at
  the end nothing is faded); a focused or chosen option is scrolled fully into view.
- Screen (/screens/[id]): Workbench. The image stage leads; a slim toolbar on it holds Previous/Next and
  zoom; a facts rail sits beside it; the page's other sections sit under it in order.

## Colour (OKLCH, tokens only)
- `--color-paper` cool near-white page; `--color-paper-2` raised bands; `--color-well` behind images.
- `--color-ink` text; `--color-ink-2` secondary text (≥ 7:1 on paper).
- `--color-rule` hairlines; `--color-control` control borders (≥ 3:1).
- `--color-accent` cobalt, only for links, focus, the current filter/section. Never a fill larger
  than a control.

## Type
- `--font-body`: IBM Plex Sans Thai (Latin and Thai; source titles stay in the site's language).
- `--font-data`: IBM Plex Mono, only for counts (Screen and page counts, n / m, section numbers). Dates and names stay in the body face.
- Sizes: 13 / 14 / 16 / 20 / 25 / 31 px (`--text-xs` … `--text-xl`). Headings 700, body 400,
  data 500. No italic headings. Metadata never below 13 px.

## Images
- One frame per device: desktop 16:10, mobile 9:16; page-type previews 3:4 on Mobile, 16:10 on Desktop. Cards in one grid share a
  frame and a scale. A Screen taller than its frame is cropped where its pattern starts
  (`lib/representative-crops.ts`), not at random.
- Images sit in a `--color-well` frame with a hairline; no shadows, no drawn browser or phone chrome.
- One card per captured page; its sections are counted on the card and shown in order on the Screen page.
- Captures that show a block or blank page are never featured and say what they are.
- The public files carry a baked-in sample watermark and face blur. The gallery never works around
  either.

## Space
4 pt scale: `--space-2xs` 4 · `--space-xs` 8 · `--space-sm` 12 · `--space-md` 16 · `--space-lg` 24 ·
`--space-xl` 40 · `--space-2xl` 64. Page gutter 16 px on phones, 32 px from 900 px.

## Controls
6 px radius on buttons, inputs, segmented filters and image wells. Primary button: ink fill. Quiet
button: hairline control border. Every control at least 44 px tall. Focus: 2 px accent ring, offset 2,
never animated.

## Motion
Built on React `<ViewTransition>` and CSS; no animation library.
- Card → Screen page: the image morphs from its card to the stage (260 ms, `--ease-out`), and back.
- Product filter change: cards that stay move to their new place; new ones fade in (180 ms), leaving ones fade
  out (120 ms).
- Fit ↔ full size: the image morphs between sizes (240 ms).
- Press: buttons scale to 0.97 (120 ms). Hover effects only on hover-capable pointers.
- Page change: root crossfade 160 ms.
- `prefers-reduced-motion: reduce` turns every animation and transition off, fades included.

## Copy
English only for gallery text; labels, not explanations. Counts are exact and come from the data.

## Navigation and footer
- Nav: wordmark, Page types, About, the Mobile/Desktop switch and a page-type search field (hidden on
  /flavors, which has its own). Phones: two rows (wordmark and links; switch and search); About moves
  to the footer only below 360 px. Filters on phones are one row that scrolls sideways.
- Previous/Next replace the history entry, so the browser's Back returns to the list in one press.
- Footer: one line, independence statement plus About and Request removal.
