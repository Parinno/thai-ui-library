# Gallery

The public, read-only gallery for the Thai UI Library. Next.js (App Router), server-rendered, reading the published store through the library query service at `public` access.

## Run

```
cd gallery
npm install
npm run dev        # http://localhost:3140
```

For a production check: `npm run build && npm start`.

The store is read from `PUBLISHED_STORE`, default `~/thai-ui-library-data/published-sample`. A small example store for tests lives in `../tests/fixtures/library`.

Pages are organised by Product Kind: `/website`, `/web-app`, `/mobile-app`. Only Website has Screens in the sample store; the others show an empty state until the store has them.

Images are served only by `/img/full/<file>`, which asks the query service whether that file may be shown. Everything else is a 404. Grids and panes ask Next's image optimiser for a size that fits; the Screen viewer uses the full file.
