# flavor-rules

Throwaway experiment for #5: what rule merges two Flavors, and what Screen count splits one into sub-Flavors, so names settle without a human?

## What was run

1. `make_screens.py` cut the Capture 20 shots into **351 Screens** (one per 2,576 px tile, cap 4 desktop / 6 mobile, tails under 400 px dropped) and embedded each with SigLIP 2 B-16 (256 px).
2. Four Haiku taggers each named the Flavors of a quarter of the Screens **with no shared list**, the worst case for drift. Result: **134 Flavor names for 351 Screens**, 52 of them used once (`data/tags_*.jsonl`).
3. A careful reference grouping (stronger model, checked thumbnails) folded the 134 names into **54 Flavors** (`data/gold.json`). This is the answer key.
4. Candidate merge rules were scored against it, pair by pair (`evaluate.py`):

| Merge rule | Precision | Recall | Flavors left |
| --- | --- | --- | --- |
| Image centroid cosine ≥ t (any t from 0.3 to 0.8) | 0.04–0.05 | 0.52–0.11 | — |
| Haiku review, names only (`data/proposal.json`) | 0.67 | 0.41 | 66 |
| **Haiku review, names + 2 example Screens each** (`data/proposal_examples.json`) | **0.69** | **0.49** | **57** |
| Same, plus image veto (no merge below cosine 0.0) | 0.76 | 0.37 | — |

Most "wrong" merges are judgment calls (e.g. "app download block" vs "app download footer"). Pair scoring punishes disagreements inside big groups heavily, so the Flavor count is the fairer measure: 57 vs the reference 54.

## Findings

- **No similarity threshold works.** Centred SigLIP 2 image centroids of synonym names vs different names: median 0.32 vs 0.11, AUC 0.59, close to chance. A 2,576 px tile squashed to 256 px shows layout and colour, not what the page is for. SigLIP 2 text similarity of the names is no better: every pair scores 0.81–0.97, and "fund detail page" vs "fund list" scores 0.95.
- **Names alone mislead.** One "app download banner" is really the top of a fee page. Showing two example Screens per name raised recall from 0.41 to 0.49 at the same precision.
- **Drift comes from tagging without a list.** Production taggers get the current Flavor list (already decided on the map), so the merge job is cleanup, not the main defence.
- **Nothing should split yet.** The largest Flavor is "article page" (41 Screens, 8 Products). Within big Flavors, k-means on image embeddings groups by width and colour, not by kind (silhouette 0.33–0.58, mixed clusters). Free-text sub-Flavors barely repeat: only one value ("site footer / link columns") reaches 3 Screens from 3 Products.
- **Tiles produce section-like Flavors.** Lower tiles get names like "site footer", "feature icon grid" or "faq accordion". This sits against "No Sections" on the map and is worth a decision.

## Answer (rules for the post-run job)

**Merge.** There is no cosine threshold. After each run, Haiku (Batch) reviews the Flavor list once, with every name shown beside two example Screens from different Products where possible, and returns synonym groups. Cost is about 17 contact sheets for 134 names, under a cent.
- Store each Screen's raw tagged name and keep Flavors as an alias table (raw name → Flavor). A merge only rewrites aliases, so a wrong merge can be undone by the next review and no data is lost.
- The image veto (cosine < 0) buys +0.07 precision for −0.12 recall. Not worth it; leave it off.

**Split.** A Flavor is reviewed for splitting when it has **≥ 40 Screens from ≥ 5 Products**. Haiku proposes sub-Flavors from the members' sub-tags plus example Screens, and the same merge review first settles the sub-tag names. A sub-Flavor is kept only if it has **≥ 10 Screens from ≥ 3 Products**, so a search for it shows more than one site's tiles. Otherwise the Flavor stays flat. Nothing in this sample qualifies. Recheck both numbers after the first full 500-site run.

## Run

    python make_screens.py <capture-20 shots dir> <data dir> <open_clip_model.safetensors>   # Screens, embeddings, contact sheets
    python make_name_sheets.py <data dir>                                                   # name + example sheets for the merge review
    python evaluate.py <data dir> [proposal_examples.json]                                  # scores

Needs `open_clip_torch`, `torch`, `transformers`, `scikit-learn` and `pillow`. Images and embeddings are not in the repo; `data/` holds the tags and groupings.
