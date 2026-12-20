# Per-site capture fixes live in one YAML file per Website

Status: accepted 2026-11-06 (#11, decided by Orca Bro for Parin). Not in effect since 2026-12-20: only the monthly run read these files, and it was removed because it opened sites without reading `robots.txt` or the blocklist. The daily collector picks its own pages and has no per-site overrides (`collector/README.md`).

Hand-listing pages for 500 Websites doesn't scale, and the automatic second-page picker in Capture 20 was weak. So:

- **Default pages:** `home`, plus up to 2 public URLs picked from nav/footer links, preferring pricing, product/fund lists, about and signup/register. Never a login-walled target. At most 3 pages × 2 widths per Website.
- **Overrides:** `capture/sites/<domain>.yaml` with `startUrl`, `extraUrls`, `consentSelectors`, `hideFixed`, `scrollContainer`, `skip`, `notes`. The pipeline writes an empty stub for every Website; a person edits one only when the monthly run fails or picks badly there.

## Scope note: no flows in v1

v1 captures only the pages above. Multi-step account opening, KYC, OTP and any authenticated or mid-flow step are out of scope. A public signup/register landing page is fine if it opens without login; the wizard steps behind it are not captured.
