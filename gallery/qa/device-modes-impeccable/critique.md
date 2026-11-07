# Impeccable critique — gallery (before the device mode), 2026-11-07

Method: dual-agent (A: isolated design-review sub-agent · B: isolated detector + browser sub-agent). A finished before B entered synthesis.
Context: `context.mjs --target gallery` → NO_PRODUCT_MD → init wrote `PRODUCT.md` (register: product) from repo docs and the owner brief. UPDATE_AVAILABLE 3.8.0→4.8.0 was not applied.

## Design health (A): 26/40, Acceptable
| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of status | 3 | The n / m counter ran from Desktop into Mobile without a signal |
| 2 | Match with the real world | 2 | Screens, pages and sections all counted at once; "1 of 6 sections" was ambiguous |
| 3 | User control | 3 | Each Previous/Next press added a history entry |
| 4 | Consistency | 2 | Mixed-device layouts differed between home, product and type pages |
| 5 | Error prevention | 3 | Stepping across devices without being told |
| 6 | Recognition over recall | 3 | 40 page types in one flat grid |
| 7 | Flexibility | 2 | No compare view, no sort |
| 8 | Aesthetic and minimalist | 3 | The phone's first screen was all chrome |
| 9 | Error recovery | 3 | The 404 is minimal |
| 10 | Help | 2 | The public-sample limit is explained only at the bottom |

## Anti-patterns
- LLM (A): AI-slop pass. No hero, gradient, glass or eyebrows; the captures carry the colour.
- Detector (B): the CLI `detect.mjs --json app components` exited 0 with no findings. The injected overlay on 5 pages at 390 and 1440 found only `flat-type-hierarchy` at phone widths (13→25 px, ratio 1.9 < 2.0). It is recorded but not changed, because the product register asks for a tight type scale and A did not flag it. There were no false positives.

## Priority issues and outcome
- **[P1] Mixed devices** in lists, counters and Previous/Next. **Fixed:** an explicit Mobile/Desktop mode, Mobile by default, carried in the URL through every route. There is no "All", and the switch on a Screen goes to the same page on the other device.
- **[P1] The phone's first screen was all chrome.** At 320 there was no capture in the first 568 px. **Fixed:**
  - the header is two rows;
  - the Device chip row is gone;
  - the Product filter is one scrolling row;
  - the space above the content is tighter;
  - Mobile cards sit two up at 320.
- **[P1] Counts contradicted each other.** **Fixed:**
  - page leads give the device count and the public count;
  - cards say "N of M sections shown" when part of a page is shown;
  - the sections strip says "5 of 6".
- **[P2] Previous/Next flooded the history.** **Fixed:** steps replace the history entry, so Back returns to the list. The check was seen failing with push and passing with replace.
- **[P2] /flavors is a flat wall and its previews repeat.** **Deferred:**
  - grouping by job needs a taxonomy decision;
  - recrops would extend the hand-picked set;
  - Mobile mode now lists 38 types, Desktop 21.

## Persona red flags (A)
- **Power designer:** Previous/Next crossed devices, and Back took 9 presses. Both are fixed.
- **One-handed phone user:** no capture showed above the fold. Fixed.
- **Thai designer:** "login" returns nothing because of the data, not the UI. Deferred.

## Image ceiling (unchanged by policy)
- Public desktop files are 720 px, so they are drawn at 0.5 file px per device px on retina at 1440.
- The baked watermark and face blur stay as they are.

---

# POST-FIX critique — discovery by task, 2026-11-07 (after device mode)

Provenance. The section above is the **baseline**: assessment A at cf41ed1, before the device mode, 26/40
"Acceptable". This section is a fresh, separate run on the discovery build (gallery-mvp `16bed31`–`f03ab0b`,
served locally on :3140). A new isolated assessment A (design review sub-agent, no access to the main
session's conclusions, given only the code, PRODUCT.md, design.md and Impeccable's critique/product
references) finished before assessment B (detector) was run or read. Grades below are A's, not derived
from tests passing. A's screenshots: scratchpad `critique-a/r2/` (not committed); evidence for this build is
`discovery-final/`.

## Design health (A, fresh): 26/40, "Good, with one structural flaw"

Visibility 3 · Real-world match 2 · Control and freedom 3 · Consistency 2 · Error prevention 3 ·
Recognition 3 · Flexibility 2 · Aesthetic and minimal 3 · Error recovery 3 · Help 2.
AI-slop verdict: passes (restrained product UI, captures are the only colour, no hero, no nested cards).
Same total as the baseline, but a different build and reviewer judging different things (the baseline's P1s,
mixed devices and phone chrome, are gone; A now scores the page-versus-section units hardest). The two
totals are not a before/after measurement.

## Assessment B (detector)

- CLI `detect.mjs --json app components`: exit 0, `[]` (no findings). `detect-cli.json`.
- Live overlay (injected `detect-antipatterns-browser.js`), 7 routes × 390/1440, both modes: `overlay-results.json`.
  - `flat-type-hierarchy` at 390 (ratio 1.6–1.9): known, accepted for the product register's tight scale (baseline decision).
  - `single-font` on the Screen page: IBM Plex Sans Thai only; the product register allows one family.
  - `cramped-padding` on /flavors: the two longest task links ("Banners and promotions", "Company and
    documents") have no vertical padding but are 44 px tall with flex-centred text (about 11 px above and
    below). False positive of the padding heuristic; not changed.
  - `gradient-text` and `theater-slop-phrase` on every page: artefacts of the injection. Before injecting,
    the page has no element with `background-clip: text` and no "theater" text; both appear only after the
    detector's own script is in the DOM.
- Agreement: A and B agree there is no slop. B found nothing A had missed; A's issues are not
  pattern-detectable (units, classification, pager meaning).

## A's issues and what happened

| Sev | Issue (A) | Outcome |
|---|---|---|
| P1 | Counts in Screens (sections) over a grid of page cards ("7 Mobile Screens" over 2 cards) | **Fixed** `3a3b845`: leads end ", from N pages"; flow checks N equals the cards. Chips and card lines still count Screens/sections, so the two units remain, now tied together. |
| P2 | Same captured page has different page types per device (Finnomena Tax Tactic: Feature icon list on Mobile, Product marketing page on Desktop) | **Open, data**: classification is per capture; relabelling the corpus is out of scope (no corpus/taxonomy change). |
| P2 | Focused Product chip clipped (273–429 at 390) | **Not reproduced as a defect**: A measured at 0 ms, mid smooth-scroll. Measured 273–429 → 203–359 by 150 ms; instant with reduced motion. Flow checks it after 300 ms; the check failed before `RowFocus` existed (342–498, focused). |
| P2 | Previous/Next steps sections, not results; a Desktop card can open at "2 / 2" | **Open**: pager semantics unchanged this round (cards open their representative section). Candidate: label the pager in sections and add next-page links. |
| P3 | "· 23 Screens" orphan, domain broken mid-word at 320, "Signup cta card", cramped 404, 768 header search half width | **Fixed** `f6732b7`. |
| P3 | Product row signals overflow only by clipping | Fade is present (`mask-image`, last 2rem; measured in the flow). It is subtle on light chips; **open** as a judgement call. |
| P3 | Task groups mix domain (Funds and markets) and UI form (Banners, Menus); 23 of 37 Mobile types have 1 Screen | **Open**: fine for this fintech-heavy sample, revisit with more products. Groups are presentation-only and live in one file. |

## What changed for discovery (this round)

- Path: mode → task → page type → product → Screen. Home: six task tiles (real preview, per-mode counts,
  page types inside) → `/flavors#task`; the Screen rail that repeated the products was removed.
- /flavors: count beside the heading, one search across all types, a row of task links, one section per task;
  searching hides empty sections. "All N page types" stays on home; capture problems keep their section.
- First preview at 390: home 372 → 317 px; /flavors 327 → 360 px (the first screen now carries the task row
  and the first section heading). Type sizes and 44 px targets unchanged; filter options went 40 → 44 px.
- Product row on phones: end fade, Tab and a chosen product scroll fully into view (gate proofs: Tab check
  failed before, selected-option check showed 507–663 "not in view" with the helper disabled).

## Remaining issues (honest)

1. Two count units (Screens = sections, cards = pages) still need reading; the lead ties them, chips do not.
2. Per-device page-type labels can disagree for one captured page (data).
3. Pager steps sections across the list; no "next page" affordance.
4. /flavors first card at 360 px on a 390 phone, 30 px lower than before, in exchange for the task row.
5. Thin types: 23 of 37 Mobile types have one Screen; previews repeat a few products.
6. Image ceiling unchanged by policy (below).

## Image ceiling (unchanged by policy)

Public desktop files are 720 px wide, drawn at 720 CSS px (0.5 file px per device px on a 2× screen), with
the baked watermark and face blur. Mobile Screens draw at 390 CSS px (0.92). No asset, gate, blur or route
change in this round; image audit: 166 requests, all under `/img/public/`, 0 hash mismatches.
