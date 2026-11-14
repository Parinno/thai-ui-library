import { readCdnImage } from '../../src/cdn-image.mjs';
import { readImageBytes } from './published-read.ts';

// On Vercel this process is the CDN origin, so it reads Backblaze directly (and the CDN caches the response).
// Anywhere else, including `next dev` on the Mac, image bytes come from that CDN. A hit does not spend B2,
// and a cap still serves what the CDN already stored.
export function readsImagesFromCdn(env: { VERCEL?: string } = process.env): boolean {
  return env.VERCEL !== '1';
}

export async function readHostedImage(key: string, env: { VERCEL?: string; GALLERY_ORIGIN?: string } = process.env): Promise<Uint8Array | null> {
  if (!readsImagesFromCdn(env)) return readImageBytes(key);
  const bytes = await readCdnImage(key, env.GALLERY_ORIGIN ? { origin: env.GALLERY_ORIGIN } : {});
  return bytes ? new Uint8Array(bytes) : null;
}
