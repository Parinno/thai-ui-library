# Design — Thai UI Library gallery

The design system for every gallery page. Read it before changing a page; amend it here when the
system needs to grow, rather than overriding it on one page. Tokens live in `app/globals.css` `:root`.

## Direction
Catalogue headings pair oversized type with a short description on navy. The animated pixel lettering and counts use gold.
The selected design combines Rise with ivory cards. The fan, compact list, circular crop
and coastal illustration were left out. Product and Screen views keep a deep navy canvas
around the original captures. Never tint captured images. Card links highlight each line of text in lime on hover and keyboard focus.

## Audience and job
UX designers looking for how Thai products handle a kind of page: find it, compare examples side by
side, then inspect one closely.

## Product Kind and width
The gallery is organised by Product Kind first (ADR 0007): Website, Web App, Mobile App, as a rail of
icon-and-label buttons in the header (a bar along the bottom on phones). Inside a Kind a second row holds Products, Patterns and Flows. A Kind with no Products,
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
  there is more than one category, then equal cards (a Screen, name, domain, category, page count) in
  the width's frame. Two to four columns, with the count in the catalogue heading.
- Product (/website/[product]/[YYYY-MM], then /patterns and /flows): Two columns under a header, with the tabs Pages, Patterns and Flows. Pages is the default: the sidebar lists the product's pages (title, one line) and the pane shows the selected page as one long image of its Sections stacked, 960 px wide at Desktop and 390 px at Mobile; both sizes list the same pages. The header counts pages. Patterns and Flows follow the tree and pane below. Header: a Product icon tile (`ProductIcon`, 84 px), a
  category tag, the name, the domain when it differs, the page count. Then one row: the month (a menu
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
  ids (`lib/page-type-groups.ts`): Whole pages · Funds and markets · News and media · Banners and
  promotions · Menus and guides · Company and documents. Labels are not changed; an unlisted type lands
  in Other page types; capture problems keep their own section.
- A pattern's results (/website/patterns/[id]): Catalogue. Equal cards in one grid in the width's
  frame. The Product filter opens a scrollable menu of links. A removable label shows the
  current choice. Task links scroll sideways on phones with a fade at the end.
- Flows across Products (/website/flows, /website/flows/[name]): rows. The first lists the tasks Flows exist for; the
  second lists each Product's Flow for one task.
- Screen (/screens/[id]): Workbench. The image stage leads; a slim toolbar on it holds Previous/Next and
  zoom; a facts rail sits beside it; the page's other sections sit under it in order. A Screen outside
  Website carries `?kind=` so the header stays in its Kind.

## Colour
Use the dark theme tokens in `app/globals.css`. Ivory catalogue cards use navy titles and blue-grey
metadata above the preview. The green accent marks current links, selected filters and keyboard
focus. Use blue-grey for the selected tree row and device switch.

## Type
IBM Plex Sans Thai Looped throughout, including the wordmark and display headings.
Use tabular figures for counts and keep metadata at least 13 px.

## Images
- One frame per device: desktop 16:10, mobile 9:16; pattern and Product previews 3:4 when mobile, 16:10 when desktop. Cards in one grid share a
  frame and a scale. A Screen taller than its frame is cropped where its pattern starts
  (`lib/representative-crops.ts`), not at random.
- Images sit in a `--color-raised` frame with a 12 px radius (5 px inside cards) and an inset hairline, no drawn browser or phone chrome. In a Product pane the phone frame is 256 by 554 and a desktop frame 480 wide at 16:10, 16 px apart.
- One card per captured page; its sections are counted on the card and shown in order on the Screen page.
- Captures that show a block or blank page are never featured and say what they are.
- Images are full resolution (ADR 0008). Grids and panes load the 720 px public file through next/image with explicit width and height so nothing shifts; the URL is `/img/...` directly, not Vercel's optimizer. The Screen viewer loads the full file.

## Space
4 pt scale: `--space-2xs` 4 · `--space-xs` 8 · `--space-sm` 12 · `--space-md` 16 · `--space-lg` 24 ·
`--space-xl` 40 · `--space-2xl` 64. Page gutter 16 px on phones, 32 px from 900 px.

## Controls
12 px radius on fields, cards and the segmented control, 8 px on buttons and rows.
Search fields have a blue-grey outline. Primary buttons use an ink fill. Focus uses a 2 px accent ring.
Desktop/Mobile is a segmented control (see Product Kind and width): a borderless track on `--color-raised`
about 34 px tall, the chosen option a blue-grey thumb, one weight (500) in
both states, 44 px to hit, vertically centred in the month and tabs row.
Product logos use 84 px tiles in the header and 28 px in lists (22 px on phones). Missing logos show the initial.

## Motion
Built on React `<ViewTransition>` and CSS; no animation library.
- Card → Screen page: the image morphs from its card to the stage (`--dur-morph`, 260 ms, `--ease-out`), and back.
- Product filter change: cards that stay move to their new place; new ones fade in (180 ms), leaving ones fade
  out (120 ms).
- Fit ↔ full size: the image morphs between sizes (`--dur-morph`, 260 ms).
- The device indicator slides to the chosen size. Menu arrows rotate and image previews fade in when loaded (180 ms).
- Press: buttons scale to 0.97 (120 ms). Hover effects only on hover-capable pointers.
- Page change: root crossfade 160 ms.
- `prefers-reduced-motion: reduce` turns every animation and transition off, fades included.

## Copy
English only for gallery text; labels, not explanations. Counts are exact and come from the data.

## Navigation and footer
- The header and content share a centred 1376 px frame. From 900 px, the header holds the wordmark,
  Product Kinds, About and pattern search. Smaller screens move Product Kinds to the bottom and search
  to a second row. Patterns has its own search. Below 360 px About is in the footer only.
- Previous/Next replace the history entry, so the browser's Back returns to the list in one press.
- Footer: one line, independence statement plus About and Request removal.
