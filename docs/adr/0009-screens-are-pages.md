# A Screen is a whole page; the slice is a Section

Status: accepted 2026-11-07, decided by Parin.

The gallery counted every tile (a slice of a long page) as a Screen, so Mobile showed far more than Desktop for the same pages (finnomena: 3 pages, 12 Desktop tiles, 24 Mobile tiles). Every Product has the same pages at both sizes, so the count that matters is pages.

- **Screen = one whole captured page at one size; Section = one slice of it** (see the glossary). `library.json`'s `screens` list holds Section records; their `pageUrl` and `viewport` say which Screen they belong to. The publisher is unchanged.
- **Query service:** the Section-level calls are renamed (`searchSections`, `getSection`, `getSectionSize`, `getSectionSource`, `SectionResult`, error `unknown_section`). New: `listScreens` and `getScreen`, a Screen being its Sections in order; a Product has `pageCount` and `sectionCount`. Two records for the same Section count once, the newest.
- **Product page tabs: Pages, Patterns, Flows.** Pages lists one item per page and shows the selected page as one long image, its Sections stacked; Desktop and Mobile list the same pages. Patterns is the old page-type tree (Flavors of Sections), and `/{kind}/page-types` becomes `/{kind}/patterns` with a 308 redirect. Flows are unchanged.
- Product cards and headers count pages, not Sections.
- The store holds no full-page capture, so a page is its Sections stacked.
