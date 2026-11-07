# Gallery MVP contract

The interface between the blur publisher (#19 slice), the library query service (#24 slice) and the gallery (#27 slice). Each side builds and tests against this file, not against the other's code.

## Published store

A folder, default `~/thai-ui-library-data/published-sample/`, overridable with `PUBLISHED_STORE`. Only the blur publisher writes it. Nothing unblurred is ever written here.

```
published-sample/
  library.json
  images/full/<sha256>.jpg     blurred, full resolution
  images/public/<sha256>.jpg   blurred, low-res (max 720 px wide), nothing drawn on it (ADR 0006)
```

Image keys are content-addressed: `<sha256>` is the hash of the file's own bytes.

## library.json

```jsonc
{
  "sample": true,                       // true = sample built from prototype captures, not a library run
  "sampleNote": "Sample from the capture-20 prototype (2026-11-06), faces blurred with YuNet",
  "generatedAt": "2026-11-07T05:00:00Z",
  "products": [
    { "id": "bblam.co.th", "name": "BBLAM", "domain": "bblam.co.th", "category": "finance-investment" }
  ],
  "flavors": [
    { "id": "fund-list", "name": "fund list", "nameTh": "หน้ารายการกองทุน" }
  ],
  "screens": [
    {
      "id": "bblam.co.th__fund__desktop__t0",
      "productId": "bblam.co.th",
      "flavor": "fund-list",            // flavor id, or "page-chrome"
      "viewport": "desktop",            // "desktop" | "mobile"
      "pageUrl": "https://www.bblam.co.th/...",
      "pageTitle": "…",
      "tileIndex": 0,
      "versions": [
        {
          "id": "bblam.co.th__fund__desktop__t0@2026-11-06",
          "capturedAt": "2026-11-06T09:00:00Z",
          "thaiRatio": 0.71,
          "blurState": "done",          // "pending" | "done" | "failed"
          "facesBlurred": 0,
          "imageKeyFull": "images/full/<sha256>.jpg",     // null unless blurState = done
          "imageKeyPublic": "images/public/<sha256>.jpg", // null unless blurState = done
          "width": 1440, "height": 900,
          "tileText": "…"
        }
      ]
    }
  ]
}
```

## Servable rule (owned by the query service)

A Version is servable when `blurState = "done"` AND it is not blocked (hook only; blocking is #29) AND its Screen's Flavor is not `page-chrome`. A Screen is shown only if it has at least one servable Version. Pending/failed Versions never reach a page or an image URL.

## Query service results

Every Screen result: `{ id, flavor, product, viewport, capturedAt, imageUrl, thaiRatio }` (latest servable Version). Access level `public` returns the public-variant URL and caps counts; `member` returns the full-res URL.
