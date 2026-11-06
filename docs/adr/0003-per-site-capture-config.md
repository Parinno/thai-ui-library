# Per-site capture fixes live in one YAML file per Website

Status: accepted 2026-11-06 (#11, decided by Orca Bro for Parin)

Hand-listing pages for 500 Websites doesn't scale, and the automatic second-page picker in Capture 20 was weak. So:

- **Default pages:** `home`, plus up to 2 public URLs picked from nav/footer links, preferring pricing, product/fund lists, about and signup/register. Never a login-walled target. At most 3 pages × 2 widths per Website.
- **Overrides:** `capture/sites/<domain>.yaml` with `startUrl`, `extraUrls`, `consentSelectors`, `hideFixed`, `scrollContainer`, `skip`, `notes`. The pipeline writes an empty stub for every Website; a person edits one only when the monthly run fails or picks badly there.
