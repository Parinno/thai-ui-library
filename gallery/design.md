# Design — Thai UI Library gallery

The design system for every gallery page. Read it before changing a page; amend it here when the
system needs to grow, rather than overriding it on one page. Tokens live in `app/globals.css` `:root`.

## Genre
Dark, modern-minimal, a utilitarian reference workbench. The captured Screens are the only imagery;
the interface around them is a neutral dark scale and areas are told apart by tone, not by lines. The
layout follows ui-pocket.com's app page (rail, top bar, sidebar tree, pane); its brand does not.

## Audience and job
UX designers looking for how Thai products handle a kind of page: find it, compare examples side by
side, then inspect one closely.

## Product Kind and width
The gallery is organised by Product Kind first (ADR 0007): Website, Web App, Mobile App, as a rail of
icon-and-label buttons down the left edge (a bar along the bottom on phones). Inside a Kind a second row holds Products, Patterns and Flows. A Kind with no Products,
patterns or Flows shows one plain line.

Desktop or Mobile is a Website Product's choice and nothing else. It is a segmented control (a radio
group: one tab stop, arrow keys, Home and End) at the right end of the Product page's month and tabs
row, on the Pages and Patterns tabs. Desktop is the default and needs nothing in the address; Mobile is
`?device=mobile`, carried by the Product's links, its Screens and Back. Everywhere else (Website
Products, patterns, Flows, Web App, Mobile App) shows one size with no control: Website at Desktop,
Web App at desktop, Mobile App at mobile. The control is never in the header. A list shows one size;
there is no "All". A Product with nothing at the chosen size says so and offers the other size.

## Page shapes
- Kind home (/website): Catalogue of Products. Heading with the Product count, a Category filter when
  there is more than one category, then equal cards (a Screen, name, domain, category, Screen count) in
  the width's frame. No hero, no Screen rail repeating the Products.
- Product (/website/[product]/[YYYY-MM], then /patterns and /flows): Two columns under a header, with the tabs Pages, Patterns and Flows. Pages is the default: the sidebar lists the product's pages (title, one line) and the pane shows the selected page as one long image of its Sections stacked, 960 px wide at Desktop and 390 px at Mobile; both sizes list the same pages. The header counts pages. Patterns and Flows follow the tree and pane below. Header: a square Screen image, a
  category tag, the name, the domain when it differs, the Screen count. Then one row: the month (a menu
  when there is more than one), a rule, the Patterns and Flows tabs. Left, a sidebar tree (pattern
  groups then patterns, or Flows) with a Screen count on each row, connector lines and a selected
  row; it is as tall as the pane, and a tree taller than the window scrolls inside a sticky box. A
  group is a small semibold muted label, its patterns are the items; the selected row changes its
  surface and gets an accent bar, never its weight. Labels stay on one line (ellipsis as a guard). Right, a pane for the selected item only: its title,
  "N Screens", then its Screens in one row at the width's proportion that scrolls sideways inside the
  pane. The selection is `?item=` (the first item when absent), pushed to history so Back works. On
  phones the tree is a select above the pane and nothing scrolls the page sideways.
- Flows: a Flow is an item of the Flows tab; its pane shows its Screens in the order of the task.
- Patterns (/website/patterns): Catalogue by task. Heading with the count, one search field across every type,
  a row of task links, then one section per task (equal cards in the width's frame). Searching hides
  empty sections and the task row. Tasks are presentation-only groups read from the existing pattern
  ids (`lib/pattern-groups.ts`): Whole pages · Funds and markets · News and media · Banners and
  promotions · Menus and guides · Company and documents. Labels are not changed; an unlisted type lands
  in Other patterns; capture problems keep their own section.
- A pattern's results (/website/patterns/[id]): Catalogue. Equal cards in one grid in the width's
  frame; a Product filter narrows the list. On phones a filter or task row is one line that scrolls
  sideways and fades over its last 2rem (the row ends with that much padding, so at the end nothing is
  faded); a focused or chosen option is scrolled fully into view.
- Flows across Products (/website/flows, /website/flows/[name]): rows. The first lists the tasks Flows exist for; the
  second lists each Product's Flow for one task.
- Screen (/screens/[id]): Workbench. The image stage leads; a slim toolbar on it holds Previous/Next and
  zoom; a facts rail sits beside it; the page's other sections sit under it in order. A Screen outside
  Website carries `?kind=` so the header stays in its Kind.

## Colour (OKLCH, tokens only, dark only: `color-scheme: dark`)
Tone scale, darkest to lightest, all neutrals leaning cool (hue 260):
- `--color-bg` 20.5% page, header, rail. `--color-surface-1` 22% sidebar. `--color-surface-2` 23.5% the main panel.
- `--color-raised` 27% cards, inputs, chips, the segmented track. `--color-raised-2` 30% hover, the selected row, the segmented thumb.
- `--color-hairline` 31%: the only lines left are the one under the month and tabs row and the tree connectors.
- Text: `--color-ink` 98% (15.7:1 on the panel), `--color-ink-2` 74% (7.2:1), `--color-ink-3` 66% (5.4:1, counts only; use ink-2 on a raised-2 selection, 4.4:1 otherwise). `--color-on-ink` is for ink-filled buttons.
- `--color-accent` cobalt lightened for dark (74% 0.14 263, 7.1:1 on the panel): links, focus, the current tab underline, the monogram. `--color-accent-wash` 32% for current filters and the month in its menu.
- Contrast is checked against WCAG AA for every text pairing above.

## Type
- `--font-body`: IBM Plex Sans Thai (Latin and Thai; source titles stay in the site's language). The only family: counts and meta use it with tabular numbers, in muted colour.
- Scale: 13 / 14 / 16 / 20 / 25 / 31 px (`--text-xs` … `--text-xl`) plus 15 for tabs and 28 for a Product's name. Product name 28/700; meta 14/400 muted; tabs 15/500 (current: full ink and an underline); pane title 20/600; tree group 14/500 ink, pattern 14/400 muted (selected: tone and full ink, weight unchanged); counts 13/400 muted. Metadata never below 13 px.

## Images
- One frame per device: desktop 16:10, mobile 9:16; pattern and Product previews 3:4 when mobile, 16:10 when desktop. Cards in one grid share a
  frame and a scale. A Screen taller than its frame is cropped where its pattern starts
  (`lib/representative-crops.ts`), not at random.
- Images sit in a `--color-raised` frame with a 12 px radius; no border, no shadows, no drawn browser or phone chrome. In a Product pane the phone frame is 256 by 554 and a desktop frame 480 wide at 16:10, 16 px apart.
- One card per captured page; its sections are counted on the card and shown in order on the Screen page.
- Captures that show a block or blank page are never featured and say what they are.
- Images are full resolution (ADR 0008). Grids and panes load the 720 px public file through next/image with explicit width and height so nothing shifts; the URL is `/img/...` directly, not Vercel's optimizer. The Screen viewer loads the full file.

## Space
4 pt scale: `--space-2xs` 4 · `--space-xs` 8 · `--space-sm` 12 · `--space-md` 16 · `--space-lg` 24 ·
`--space-xl` 40 · `--space-2xl` 64. Page gutter 16 px on phones, 32 px from 900 px.

## Controls
12 px radius on cards, inputs and the segmented control; 6 px on buttons, chips and rows. No control has a
border: it is a raised tone. Primary button: ink fill. Quiet button: raised tone. Every control has at
least a 44 px hit area. Focus: 2 px accent ring, offset 2, never animated.
Desktop/Mobile is a segmented control (see Product Kind and width): a borderless track on `--color-raised`
about 34 px tall, the chosen option a `--color-raised-2` thumb with a soft shadow, one weight (500) in
both states, 44 px to hit, vertically centred in the month and tabs row.
A Product's monogram tile is 122 px with a 28 px radius, the first letter in accent on `--color-accent-wash`,
until real app icons are captured (the capture data holds no favicon or og:image).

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
- Nav: wordmark, a pattern search field in the middle (hidden on a Kind's patterns, which has its own)
  and About. Phones: two rows (wordmark and About; search); About moves to the footer only below 360 px. Filters on phones are one
  row that scrolls sideways.
- Previous/Next replace the history entry, so the browser's Back returns to the list in one press.
- Footer: one line, independence statement plus About and Request removal.
