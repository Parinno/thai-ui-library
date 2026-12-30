# Product

## Register

product

## Users
UX designers looking for how real Thai products handle a kind of page or step (a pricing page, an OTP
step, a Thai address form). They come with a page type in mind, want to find examples fast, compare
several side by side on the same device, then inspect one closely. AI agents use the same library
through MCP; the web gallery is the human surface.

## Product Purpose
A public, read-only reference library of real Thai web and app UI, captured so designers and agents
can see how Thai products solve UI problems, including the Thai-only patterns the big libraries miss
(PromptPay QR, e-KYC with national ID, LINE login, Thai address forms, Buddhist-era dates, SMS OTP).
Success: a designer finds the page type, compares like with like on one device, and reaches a
useful, honestly labelled capture in a few steps.

## Brand Personality
Quiet, exact, utilitarian. A reference workbench, not a showcase: the captured Screens are the only
colour and imagery, the chrome stays neutral. Labels, not explanations. Counts are exact and come
from the data. Independent of the products it shows.

## Anti-references
- Generic AI landing pages: marketing hero, call-to-action buttons, stat-led proof bars.
- Cream or empty decorative chrome that competes with or replaces the captures.
- Drawn browser or phone frames, shadows and decoration around captures.
- Mixing desktop and mobile captures in one list, so like cannot be compared with like.
- Showing block pages or blank captures as if they were the product's design.

## Design Principles
1. The captures lead. Every layout decision serves finding, comparing and inspecting real Screens.
2. Compare like with like. One device at a time, one frame and scale per grid.
3. Truthful by default. Exact counts, honest empty states, capture problems named, no invented
   content or imagery.
4. Earned familiarity. Standard, keyboard-first controls a designer trusts at once; motion only to
   show where something went.
5. Protect what is published. A takedown and the blocklist are the boundary (ADR 0004); the
   interface never works around them. Full-resolution images are shown to everyone (ADR 0008).

## Accessibility & Inclusion
WCAG 2.2 AA: full keyboard use with an immediately visible focus ring, 44 px controls, text contrast
at or above AA. `prefers-reduced-motion: reduce` turns off every animation, fades included. English
interface; a Product goes by its short English name (Thai only when it has none), and a page by
its job in English followed by the site's own words in their language. The source page title stays
unchanged in a Section's details, and names must render and search well in Thai and English.

<!-- Derived by Impeccable init (2026-11-07) from CONTEXT.md, GLOSSARY.md, gallery/design.md,
gallery/README.md, docs/adr and the owner's t42u/t43u brief. The visual system lives in
gallery/design.md. -->
