# Page shapes reduced from real sites

- `slide-menu.html`: disthai.com about page on a phone, 2026-12-19. The document is 885 px tall and does not scroll; the menu is a 312 px fixed panel parked at left -312 whose list is about 40,000 px long.
- `app-shell.html`: a page whose content scrolls inside a full-height container while the document does not (Angular Material's `mat-sidenav-content`).
- `next-error-after-scroll.html`: kapook.com's desktop home on a GitHub runner, 2026-12-19. A Next.js App Router page that read in full and showed Next.js 16's built-in error screen by the time it was shot, with status 200. The error markup is what `next@16.5.3` renders (`dist/client/components/builtin/global-error.js`, `error-styles.js`); here a scroll sets it off.
