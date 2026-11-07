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
