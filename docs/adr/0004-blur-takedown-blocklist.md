# Face blur, takedown and blocklist

Status: accepted 2026-11-06 (map Fog, decided by Orca Bro for Parin; follows #6); face blur part removed 2026-11-07

- **Face blur: removed 2026-11-07 by Parin's decision.** Faces in captured Screens are published as captured, with no face detection step. (Originally: a local OpenCV YuNet step blurred faces before anything was served.) The 213 images published before then stay as they are (blurred). Takedown and the blocklist below are now what protect people in a Screen.
- **Text personal data** (names, reviews, Thai ID numbers, phone numbers, emails): not blurred in v1, because there is no OCR step. Takedown covers it; OCR blur can come later.
- **Takedown:** the public gallery has a takedown / not-affiliated form. Each accepted request adds a blocklist entry by Product domain, by Screen Version id, or both.
- **Blocklist:** blocked Screen Versions are excluded from the gallery and every MCP tool, and a blocked domain is skipped by the next capture run. Every blocklist change goes into an append-only audit log (when, what, why, request reference).
- Already decided in #6 and kept: polite capture, no bulk download, no image sales.
