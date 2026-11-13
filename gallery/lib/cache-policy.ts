// How the hosted gallery keeps Backblaze B2 reads off the request path.
// Image names are content hashes, so a successful response can be cached for a year.
// library.json changes on publish, so it is revalidated on a short interval.
// B2's $0 cap fails the download with a 403 once the day's bandwidth or Class B
// transactions are used up. Those failures must not be stored: a cached 503 would
// keep the gallery down after the cap resets.

// How long a cached library.json is trusted before we HEAD it again. The body
// is downloaded only when the etag changes. Five minutes of full downloads
// would be about 1.35 GB/day for a 4.7 MB file.
export const LIBRARY_REVALIDATE_SECONDS = 300;

// Vercel Runtime Cache refuses an item over 2 MB. Values are JSON, so a stored
// string must stay under that after JSON.stringify. The live library.json is
// about 4.7 MB, so it is gzipped and, if still too big, split into several keys.
export const DATA_CACHE_JSON_LIMIT = 1_800_000;

// A missing image is remembered briefly so a hot 404 is not a B2 call per request.
// Short on purpose: the file may be uploaded a moment later, and the HTTP
// response itself stays no-store.
export const MISSING_IMAGE_SECONDS = 60;

// One Runtime Cache value, in characters of the stored string. Base64 has no
// characters that JSON escapes, so the stored JSON is this plus two quotes.
export const CACHE_CHUNK_CHARS = 1_200_000;

export const IMAGE_BROWSER_CACHE_CONTROL = 'public, max-age=31536000, immutable';
// s-maxage is what Vercel's CDN and Next's image optimiser both honour.
export const IMAGE_CDN_CACHE_CONTROL = 'public, s-maxage=31536000, immutable';

export const ERROR_CACHE_CONTROL = 'private, no-store';

export function imageSuccessHeaders(contentType: string): Record<string, string> {
  return {
    'Content-Type': contentType,
    // Browser. max-age survives a redeploy for anyone who already has the file.
    // immutable is safe because the file name is the hash of its bytes.
    'Cache-Control': IMAGE_BROWSER_CACHE_CONTROL,
    // Shared caches in front of Vercel. When this is set, Vercel forwards
    // Cache-Control to the browser unchanged.
    'CDN-Cache-Control': IMAGE_CDN_CACHE_CONTROL,
    // Vercel only. Highest priority, stripped before the response leaves the CDN.
    // This entry is per deployment. Image bytes are not also stored in the
    // Runtime Cache: a Hobby plan pauses that cache after 200K writes a month.
    'Vercel-CDN-Cache-Control': IMAGE_CDN_CACHE_CONTROL,
    'X-Content-Type-Options': 'nosniff',
    // A logo may be an SVG, which can carry script: it may only be drawn, never run.
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  };
}

export function errorCacheHeaders(): Record<string, string> {
  return {
    'Cache-Control': ERROR_CACHE_CONTROL,
    'CDN-Cache-Control': 'no-store',
    'Vercel-CDN-Cache-Control': 'no-store',
  };
}
