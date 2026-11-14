// Image bytes for a reader that is not the Vercel origin.
// The public gallery caches /img/<variant>/<file> for a year. A hit does not touch Backblaze.
// A miss is one download by Vercel, then the CDN keeps it. A cap or an outage is one failed
// response and then an error: this function does not retry.

export const DEFAULT_GALLERY_ORIGIN = 'https://thai-ui-library.vercel.app';

export function galleryImageUrl(key, origin = DEFAULT_GALLERY_ORIGIN) {
  const parts = key.split('/');
  if (!key.startsWith('images/') || key.startsWith('/') || parts.includes('..') || parts.length < 3) {
    throw new Error(`refusing to fetch an image outside the published store: ${key}`);
  }
  return `${String(origin).replace(/\/$/, '')}/img/${key.slice('images/'.length)}`;
}

export async function readCdnImage(key, { origin = DEFAULT_GALLERY_ORIGIN, fetchImpl = globalThis.fetch } = {}) {
  const url = galleryImageUrl(key, origin);
  let response;
  try {
    response = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
  } catch (error) {
    throw new Error(`The image store is unavailable (${error.message}). Not retrying.`);
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`The image store is unavailable (HTTP ${response.status}). Not retrying.`);
  return Buffer.from(await response.arrayBuffer());
}
