import fs from 'node:fs/promises';
import path from 'node:path';
import { ACCESS, query } from '@/lib/library';
import { LibraryError } from '../../../../../src/library-query.mjs';

const contentTypes: Record<string, string> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

type Context = { params: Promise<{ variant: string; file: string }> };

// The only door to the image files: a key is served only if the query service says it may be shown. Anything else, including odd paths, is a plain 404.
export async function GET(_request: Request, { params }: Context) {
  const { variant, file } = await params;
  let filePath: string;
  try {
    ({ filePath } = query.resolveImage({ access: ACCESS, key: `images/${variant}/${file}` }));
  } catch (error) {
    if (error instanceof LibraryError && error.code === 'unknown_image') return new Response('Not found', { status: 404 });
    throw error;
  }
  const contentType = contentTypes[path.extname(filePath).toLowerCase()];
  if (!contentType) return new Response('Not found', { status: 404 });
  const bytes = await fs.readFile(filePath);
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': contentType,
      // A logo may be an SVG, which can carry script: it may only be drawn, never run.
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      // The file name is the hash of its bytes, so it never changes.
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
