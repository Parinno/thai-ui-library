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

Images are served only by `/img/public/<file>`, which asks the query service whether a public visitor may see that file. Everything else is a 404.
