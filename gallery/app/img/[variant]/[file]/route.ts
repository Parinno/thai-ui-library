import fs from 'node:fs/promises';
import path from 'node:path';
import { ACCESS, b2Reader, query, storeSource } from '@/lib/library';

const contentTypes: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

type Context = { params: Promise<{ variant: string; file: string }> };

// The only door to the image files: a key is served only if the query service says it may be shown.
// Anything else, including odd paths, is a plain 404. Served from the local folder, or streamed from B2.
export async function GET(_request: Request, { params }: Context) {
  const { variant, file } = await params;
  let key: string;
  let filePath: string | null;
  try {
    ({ key, filePath } = query.resolveImage({ access: ACCESS, key: `images/${variant}/${file}` }));
  } catch (error) {
    // Matched by code, not by class: the query service may be bundled twice (server start and routes).
    if ((error as { code?: string }).code === 'unknown_image') return new Response('Not found', { status: 404 });
    throw error;
  }
  const contentType = contentTypes[path.extname(key).toLowerCase()];
  if (!contentType) return new Response('Not found', { status: 404 });
  const headers: Record<string, string> = {
    'Content-Type': contentType,
    // The file name is the hash of its bytes, so it never changes. s-maxage lets a CDN keep it too.
    'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
    // A logo may be an SVG, which can carry script: it may only be drawn, never run.
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  };

  if (storeSource().kind === 'local') {
    const bytes = await fs.readFile(filePath!);
    return new Response(new Uint8Array(bytes), { headers });
  }
  const object = await b2Reader().get(key);
  if (!object) return new Response('Not found', { status: 404 });
  if (object.contentLength !== undefined) headers['Content-Length'] = String(object.contentLength);
  return new Response(object.body, { headers });
}
