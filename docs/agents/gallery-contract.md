# Gallery MVP contract

The interface between the blur publisher (#19 slice), the library query service (#24 slice) and the gallery (#27 slice). Each side builds and tests against this file, not against the other's code.

## Published store

Readers use the private Backblaze B2 bucket under the prefix `published/` (ADR 0010). The local folder (`PUBLISHED_STORE`, historically `~/thai-ui-library-data/published-sample/`) is the staging directory the publisher writes before upload: new images and the rewritten `library.json`. It does not have to hold images that are already on B2. Only the publisher writes it. Nothing unblurred is ever written here.

Logical layout, both under `published/` in the bucket and inside the staging directory:

```
library.json
images/full/<sha256>.webp    full resolution
images/public/<sha256>.webp  low-res (max 720 px wide). Gallery lists and thumbnails serve it; a query result's imageUrl stays the full image.
images/icons/<sha256>.png    Product icon, or the Product's iconKey is null
```

Image keys are content-addressed: `<sha256>` is the hash of the file's own bytes. Screen images published before they became WebP keep their `.jpg` keys, so a reader takes either.

## library.json

The `screens` list holds Section records: one slice of a page, cut in reading order. A Screen (one whole page at one size) is the Sections that share a `productId`, `pageUrl` and `viewport` (ADR 0009).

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
      "kind": "website",                // optional: "website" | "web-app" | "mobile-app"; absent = "website"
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
          "httpStatus": 200,            // optional: the HTTP status the page answered with when captured
          "blurState": "done",          // "pending" | "done" | "failed"
          "facesBlurred": 0,
          "imageKeyFull": "images/full/<sha256>.webp",     // null unless blurState = done
          "imageKeyPublic": "images/public/<sha256>.webp", // null unless blurState = done
          "width": 1440, "height": 900,
          "tileText": "…"
        }
      ]
    }
  ],
  "flows": [                            // optional; absent = no Flows
    {
      "id": "bblam.co.th__onboarding__2026-11",
      "productId": "bblam.co.th",
      "kind": "website",
      "name": "Onboarding",             // the task; Flows with the same name are compared across Products
      "capturedAt": "2026-11-06T09:00:00Z",
      "screenIds": ["bblam.co.th__fund__desktop__t0"]   // Screen ids, in the order of the task
    }
  ]
}
```

A Product's kinds are not stored; the query service derives them from its Screens. A capture month is the Bangkok-time month of a Version's `capturedAt`; a month shows each Screen as its latest Version up to the end of that month.

## Servable rule (owned by the query service)

A Version is servable when `blurState = "done"` AND it is not blocked (hook only; blocking is #29) AND its Screen's Flavor is not `page-chrome` AND it is not a block or error page: the Flavor is not `error-page` (the classifier's name for a block or challenge page), no other slice of the same page has that Flavor, and `httpStatus`, when recorded, is below 400. Neither Flavor needs to be listed in `flavors`. A Screen is shown only if it has at least one servable Version. Pending/failed Versions never reach a page or an image URL.

A Flow lists only its servable Screens, in its own order, each as it looked in the Flow's capture month; a Flow with none does not exist.

## Names

`library.json` keeps what was captured: the Product's own name and each page's `pageTitle`. The query service names them when it reads (`SPEC.md`, "Names"):

- A Product's `name` in every result is its short English product name (Thai only when it has none), from `data/names/sites.tsv`, else by rule, else its domain.
- `pageName` says what a page is for: an English job (`Careers`, `News article`), then `: ` and the site's own words where the job alone does not say which page, or only those words when no job is sure. From `data/names/pages.tsv`, else by rule. No two pages of a Product share one.
- `pageName` and `pageTitle` are both on `listScreens`, `getScreen` and `getSectionSource`.
- Untagged Website Sections use their page job as their Flavor when that job has at least 10 servable Sections from three Products across both viewports. Other untagged Sections keep their Flavor. Home, About us, and Article use `home-page`, `about-page`, and `article-page`; job names and Thai names come from `job` and `jobTh`. The query leaves `library.json` unchanged.
- `searchSections` text matches the page name, the job's Thai name, the Product's name, the name in `library.json`, the domain and the title, besides the Flavor names and tile text.

## Query service results

Every Screen result: `{ id, flavor, product, viewport, capturedAt, imageUrl, thaiRatio }` (latest servable Version). `imageUrl` is the full-resolution image for everyone, and nothing is capped: every match is returned, up to the `limit` asked for. The gallery's lists, grids and thumbnails show that version's `imageKeyPublic` (the 720 px file) instead, and fall back to `imageUrl` when the public file is missing. The Screen page keeps `imageUrl`. There is no membership (ADR 0008), so `public` and `member` answer the same; the `access` argument is only checked.

Product results also carry `kinds`. Screen results stay these seven fields; a Screen's `kind` comes from `getScreenSource`. `searchScreens` also filters by `kind` and by `month` (`"YYYY-MM"`), `listProducts` and `getProduct` by `kind`, and `listProductMonths` gives a Product's capture months, newest first. Flows: `listFlows` (by `kind`, `product`, `month`, `name`), `listFlowNames` (per `kind`) and `getFlow`.
