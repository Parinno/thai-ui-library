// How the hosted gallery keeps Backblaze B2 reads off the request path.
// Image names are content hashes, so a successful response can be cached for a year.
// library.json changes on publish, so it is revalidated on a short interval.
// B2's $0 cap fails the download with a 403 once the day's bandwidth or Class B
// transactions are used up. Those failures must not be stored: a cached 503 would
// keep the gallery down after the cap resets.

export const LIBRARY_REVALIDATE_SECONDS = 300;

// Next's data cache stores JSON and refuses an entry over 2 MB (it warns in
// production and throws in `next dev`). Stay under that after JSON.stringify,
// which adds quotes around a string.
export const DATA_CACHE_JSON_LIMIT = 1_800_000;

export const IMAGE_BROWSER_CACHE_CONTROL = 'public, max-age=31536000, immutable';
// s-maxage is what Vercel's CDN and Next's image optimiser both honour.
export const IMAGE_CDN_CACHE_CONTROL = 'public, s-maxage=31536000, immutable';

export const ERROR_CACHE_CONTROL = 'private, no-store';

export function exceedsDataCache(value: string) {
  return JSON.stringify(value).length > DATA_CACHE_JSON_LIMIT;
}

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
    // The CDN cache key includes the deployment, so this does not by itself
    // survive a redeploy; the data cache does, for files that fit.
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
