# Design — Thai UI Library gallery

The design system for every gallery page. Read it before changing a page; amend it here when the
system needs to grow, rather than overriding it on one page. Tokens live in `app/globals.css` `:root`.

## Genre
modern-minimal, used as a utilitarian reference workbench. The captured Screens are the only colour
and the only imagery; the interface around them stays neutral and quiet.

## Audience and job
UX designers looking for how Thai products handle a kind of page: find it, compare examples side by
side, then inspect one closely.

## Product Kind and width
The gallery is organised by Product Kind first (ADR 0007): Website, Web App, Mobile App, as a rail of
icon-and-label buttons down the left edge (a bar along the bottom on phones). Inside a Kind a second row holds Products, Page types and Flows. A Kind with no Products,
page types or Flows shows one plain line.

Desktop or Mobile is a Website Product's choice and nothing else. It is a segmented control (a radio
group: one tab stop, arrow keys, Home and End) at the right end of the Product page's month and tabs
row, on the Page types tab. Desktop is the default and needs nothing in the address; Mobile is
`?device=mobile`, carried by the Product's links, its Screens and Back. Everywhere else (Website
Products, page types, Flows, Web App, Mobile App) shows one size with no control: Website at Desktop,
Web App at desktop, Mobile App at mobile. The control is never in the header. A list shows one size;
there is no "All". A Product with nothing at the chosen size says so and offers the other size.

## Page shapes
- Kind home (/website): Catalogue of Products. Heading with the Product count, a Category filter when
  there is more than one category, then equal cards (a Screen, name, domain, category, Screen count) in
  the width's frame. No hero, no Screen rail repeating the Products.
- Product (/website/[product]/[YYYY-MM]): Two columns under a header. Header: a square Screen image, a
  category tag, the name, the domain when it differs, the Screen count. Then one row: the month (a menu
  when there is more than one), a rule, the Page types and Flows tabs. Left, a sidebar tree (page-type
  groups then page types, or Flows) with a Screen count on each row, connector lines and a selected
  row; it is as tall as the pane, and a tree taller than the window scrolls inside a sticky box. A
  group is a small semibold muted label, its page types are the items; the selected row changes its
  surface and gets an accent bar, never its weight. Labels stay on one line (ellipsis as a guard). Right, a pane for the selected item only: its title,
  "N Screens", then its Screens in one row at the width's proportion that scrolls sideways inside the
  pane. The selection is `?item=` (the first item when absent), pushed to history so Back works. On
  phones the tree is a select above the pane and nothing scrolls the page sideways.
- Flows: a Flow is an item of the Flows tab; its pane shows its Screens in the order of the task.
- Page types (/website/page-types): Catalogue by task. Heading with the count, one search field across every type,
  a row of task links, then one section per task (equal cards in the width's frame). Searching hides
  empty sections and the task row. Tasks are presentation-only groups read from the existing page-type
  ids (`lib/page-type-groups.ts`): Whole pages · Funds and markets · News and media · Banners and
  promotions · Menus and guides · Company and documents. Labels are not changed; an unlisted type lands
  in Other page types; capture problems keep their own section.
- A page type's results (/website/page-types/[id]): Catalogue. Equal cards in one grid in the width's
  frame; a Product filter narrows the list. On phones a filter or task row is one line that scrolls
  sideways and fades over its last 2rem (the row ends with that much padding, so at the end nothing is
  faded); a focused or chosen option is scrolled fully into view.
- Flows across Products (/website/flows, /website/flows/[name]): rows. The first lists the tasks Flows exist for; the
  second lists each Product's Flow for one task.
- Screen (/screens/[id]): Workbench. The image stage leads; a slim toolbar on it holds Previous/Next and
  zoom; a facts rail sits beside it; the page's other sections sit under it in order. A Screen outside
  Website carries `?kind=` so the header stays in its Kind.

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
- One frame per device: desktop 16:10, mobile 9:16; page-type and Product previews 3:4 when mobile, 16:10 when desktop. Cards in one grid share a
  frame and a scale. A Screen taller than its frame is cropped where its pattern starts
  (`lib/representative-crops.ts`), not at random.
- Images sit in a `--color-well` frame with a hairline; no shadows, no drawn browser or phone chrome.
- One card per captured page; its sections are counted on the card and shown in order on the Screen page.
- Captures that show a block or blank page are never featured and say what they are.
- The public files are face-blurred and at most 720 px wide. The gallery never works around either.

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
- Frame: the rail, header row and content sit in one centred frame, 88 px rail plus the 1360 px page
  width, so the wordmark lines up with the rail's left edge and About with the content's right edge.
- Nav: wordmark, a page-type search field in the middle (hidden on a Kind's page types, which has its own)
  and About. Phones: two rows (wordmark and About; search); About moves to the footer only below 360 px. Filters on phones are one
  row that scrolls sideways.
- Previous/Next replace the history entry, so the browser's Back returns to the list in one press.
- Footer: one line, independence statement plus About and Request removal.
