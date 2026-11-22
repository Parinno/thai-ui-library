import path from 'node:path';
import { libraryErrorCode } from '../../src/library-query.mjs';
import { errorCacheHeaders, imageSuccessHeaders } from './cache-policy.ts';

const contentTypes: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

export type ResolvedImage = { key: string; filePath: string | null };

function textResponse(status: number, message: string) {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...errorCacheHeaders() } });
}

// Serves one content-hashed image. A B2 failure is a short 503 that no cache may keep.
// A missing or unknown key is a 404 with the same no-store headers: 404 is a status
// Vercel would otherwise cache, and a file can appear in the bucket a moment later.
export async function servePublishedImage({
  variant,
  file,
  resolve,
  source,
  readLocal,
  readRemote,
}: {
  variant: string;
  file: string;
  resolve: (key: string) => ResolvedImage;
  source: 'local' | 'b2';
  readLocal: (filePath: string) => Promise<Uint8Array>;
  readRemote: (key: string) => Promise<Uint8Array | null>;
}): Promise<Response> {
  const key = `images/${variant}/${file}`;
  let resolved: ResolvedImage;
  try {
    resolved = resolve(key);
  } catch (error) {
    if (libraryErrorCode(error) === 'unknown_image') return textResponse(404, 'Not found');
    console.error('Could not resolve an image against the published library:', (error as Error).message);
    return textResponse(503, 'The image store is unavailable');
  }
  const contentType = contentTypes[path.extname(resolved.key).toLowerCase()];
  if (!contentType) return textResponse(404, 'Not found');

  let bytes: Uint8Array | null;
  try {
    bytes = source === 'local' ? await readLocal(resolved.filePath!) : await readRemote(resolved.key);
  } catch (error) {
    if (source === 'local' && (error as { code?: string }).code === 'ENOENT') return textResponse(404, 'Not found');
    console.error('Could not read an image from the published store:', (error as Error).message);
    return textResponse(503, 'The image store is unavailable');
  }
  if (!bytes) return textResponse(404, 'Not found');
  return new Response(Buffer.from(bytes), { headers: imageSuccessHeaders(contentType) });
}
