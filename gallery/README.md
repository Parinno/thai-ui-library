# Gallery

The public, read-only gallery for the Thai UI Library. Next.js (App Router), server-rendered, reading the published store through the library query service at `public` access.

## Run

Exactly one store must be configured. There is no default: with none, or both, the server stops at start with a message.

```
cd gallery
npm install
PUBLISHED_STORE_B2_PREFIX=published/ npm run dev    # http://localhost:3140
```

`B2_BUCKET`, `B2_ENDPOINT`, `B2_REGION`, `B2_KEY_ID` and `B2_APPLICATION_KEY` must be set as well (a read-only key is enough). Do not set `PUBLISHED_STORE` at the same time. Library pages read `library.json` from Backblaze. Image requests are answered from `https://thai-ui-library.vercel.app/img/...`, so browsing on the Mac does not download image bytes from B2. A small example store for tests still uses a local folder: `PUBLISHED_STORE=../tests/fixtures/library npm run dev`.

For a production check: `npm run build && npm start`. For the tests: `npm run build && node --test qa/*.test.mjs`.

### Store settings

| Name | Meaning |
|---|---|
| `PUBLISHED_STORE_B2_PREFIX` | The prefix of the published store in the private Backblaze B2 bucket, e.g. `published/`. Needs the five settings below. This is how local dev and the hosted site read the library. |
| `B2_BUCKET`, `B2_ENDPOINT`, `B2_REGION`, `B2_KEY_ID`, `B2_APPLICATION_KEY` | The bucket and a read key for it. Only read when `PUBLISHED_STORE_B2_PREFIX` is set. |
| `PUBLISHED_STORE` | A local folder holding `library.json` and `images/`. For a fixture store, not for `published-sample`. |

Hosted, `library.json` (about 11 MB) is gzipped and stored in the Vercel Runtime Cache. A warm process rechecks it with `HeadObject` every five minutes and downloads the body only when the etag changes. A page awaits `openLibrary()` before it reads the library, so the first request of a new process gets a saved copy even while B2 refuses reads: the one in that cache, or the one the deployment was built with (`scripts/save-library.mjs`). On Vercel, images are read from B2 by `/img/<variant>/<file>` and answered with `Cache-Control: public, max-age=31536000, immutable`, `CDN-Cache-Control` and `Vercel-CDN-Cache-Control` of `public, s-maxage=31536000, immutable`. Image bytes are not stored in the Runtime Cache. A B2 cap error is `no-store` and pauses image fetches for a minute. Off Vercel, that same route fetches the prod CDN URL instead of B2, one request and no retry. Nothing is read from `published-sample`.

Vercel deploys the gallery from Git, but `vercel.json` cancels the build of a commit that changes nothing under `gallery/`, `src/`, `data/names/` or `.vercelignore`, because every deploy empties the CDN's image cache. After changing only a setting in Vercel, redeploy with "Use project's Ignore Build Step" unchecked.

Pages are organised by Product Kind: `/website`, `/web-app`, `/mobile-app`. Only Website has Screens in the sample store; the others show an empty state until the store has them.

Images are served by `/img/<variant>/<file>`, which asks the query service whether that file may be shown. Anything else is a 404. Lists, grids and thumbnails use the 720 px public file (`/img/public/...`), and fall back to the full file when a screen has no public variant. The Screen viewer uses the full file (`/img/full/...`). next/image does not rewrite those URLs (`images.unoptimized`): Vercel image optimization returns 402 once the Hobby quota is used.
