# Face blur, takedown and blocklist

Status: accepted 2026-11-06 (map Fog, decided by Orca Bro for Parin; follows #6)

- **Face blur:** after capture and before anything is served, a local step blurs faces in every Screen image with OpenCV's YuNet face detector (`cv2.FaceDetectorYN`, free, small ONNX model, runs on this Mac). Until that step is built, it logs `blur pending` and marks the Screen Version so the gallery and MCP don't serve it. No paid blur service.
- **Text personal data** (names, reviews, Thai ID numbers, phone numbers, emails): not blurred in v1, because there is no OCR step. Takedown covers it; OCR blur can come later.
- **Takedown:** the public gallery has a takedown / not-affiliated form. Each accepted request adds a blocklist entry by Product domain, by Screen Version id, or both.
- **Blocklist:** blocked Screen Versions are excluded from the gallery and every MCP tool, and a blocked domain is skipped by the next capture run. Every blocklist change goes into an append-only audit log (when, what, why, request reference).
- Already decided in #6 and kept: polite capture, no bulk download, no image sales.
