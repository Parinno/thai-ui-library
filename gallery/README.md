# Gallery

The public, read-only gallery for the Thai UI Library. Next.js (App Router), server-rendered, reading the published store through the library query service at `public` access.

## Run

Exactly one store must be configured. There is no default: with none, or both, the server stops at start with a message.

```
cd gallery
npm install
PUBLISHED_STORE=~/thai-ui-library-data/published-sample npm run dev    # http://localhost:3140
```

For a production check: `npm run build && npm start`. A small example store for tests lives in `../tests/fixtures/library`.

### Store settings

| Name | Meaning |
|---|---|
| `PUBLISHED_STORE` | A local folder holding `library.json` and `images/` (development). |
| `PUBLISHED_STORE_B2_PREFIX` | The prefix of the published store in the private Backblaze B2 bucket, e.g. `published/` (hosted). Needs the five settings below. |
| `B2_BUCKET`, `B2_ENDPOINT`, `B2_REGION`, `B2_KEY_ID`, `B2_APPLICATION_KEY` | The bucket and a read key for it. Only read when `PUBLISHED_STORE_B2_PREFIX` is set. |

Hosted, `library.json` (about 4.7 MB) is gzipped and stored in the Vercel Runtime Cache under explicit keys. A request rechecks it with `HeadObject` every five minutes and downloads the body only when the etag changes. Images are read by `/img/<variant>/<file>` and answered with `Cache-Control: public, max-age=31536000, immutable`, `CDN-Cache-Control` and `Vercel-CDN-Cache-Control` of `public, s-maxage=31536000, immutable`. The bytes are also stored in that Runtime Cache, in pieces under 2 MB, so a redeploy does not download them again while the cache holds them. A B2 error is `no-store`. A missing image is remembered for a minute. Nothing is read from the local disk in hosted mode.

Pages are organised by Product Kind: `/website`, `/web-app`, `/mobile-app`. Only Website has Screens in the sample store; the others show an empty state until the store has them.

Images are served by `/img/<variant>/<file>`, which asks the query service whether that file may be shown. Anything else is a 404. Lists, grids and thumbnails use the 720 px public file (`/img/public/...`), and fall back to the full file when a screen has no public variant. The Screen viewer uses the full file (`/img/full/...`). Grids and panes still ask Next's image optimiser for a size that fits.
