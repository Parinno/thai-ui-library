import fs from 'node:fs/promises';
import { errorCacheHeaders } from '@/lib/cache-policy';
import { servePublishedImage } from '@/lib/image-response';
import { ACCESS, ensureLibrary, query, storeSource } from '@/lib/library';
import { readHostedImage } from '@/lib/image-source';

type Context = { params: Promise<{ variant: string; file: string }> };

// The only door to the image files: a key is served only if the query service says it may be shown.
// Anything else, including odd paths, is a plain 404. Local folder, B2 on Vercel, or the prod CDN
// when this process is not the origin. Successful responses carry a year-long immutable cache.
// Failures are no-store, so a B2 cap error cannot sit on the CDN after the cap resets.
export async function GET(_request: Request, { params }: Context) {
  const { variant, file } = await params;
  const source = storeSource();
  if (source.kind === 'b2') {
    try {
      await ensureLibrary();
    } catch (error) {
      console.error('Could not read the published library from Backblaze B2:', (error as Error).message);
      return new Response('The image store is unavailable', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...errorCacheHeaders() },
      });
    }
  }
  return servePublishedImage({
    variant,
    file,
    resolve: (key) => query.resolveImage({ access: ACCESS, key }),
    source: source.kind,
    readLocal: async (filePath) => new Uint8Array(await fs.readFile(filePath)),
    readRemote: (key) => readHostedImage(key),
  });
}
