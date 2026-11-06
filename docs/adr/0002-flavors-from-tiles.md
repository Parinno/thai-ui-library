# Flavors are page kinds, kept as an alias table

Status: accepted 2026-11-06 (#5, map Fog "lower tiles vs No Sections")

A long page is cut into several Screens (one per 2,576 px tile). Tagged on their own, lower tiles got section names such as "site footer" or "feature icon grid", which would bring back Sections by the side door.

- Every tile is still captured and tagged as a Screen.
- The tagging prompt asks for the Flavor of the **page** the tile belongs to, not the part of the page it shows.
- Each Screen keeps the raw name the tagger gave it. Flavors are an alias table (raw name → Flavor), rewritten by the post-run merge job, so a wrong merge can be undone.
- The merge job aliases chrome-only names (footer, navigation, cookie banner, generic feature grid) to `page-chrome`, which is not a first-class Flavor and is not listed in the gallery or MCP.
- Merge: Haiku reviews the Flavor list each run, each name shown with 2 example Screens. No similarity threshold, because SigLIP 2 can't tell synonyms apart (AUC 0.59).
- Split: review a Flavor at ≥ 40 Screens from ≥ 5 Products; keep a sub-Flavor at ≥ 10 Screens from ≥ 3 Products.

Evidence: `prototypes/flavor-rules/README.md`.
