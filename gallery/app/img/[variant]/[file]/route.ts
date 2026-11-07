import fs from 'node:fs/promises';
import { ACCESS, query } from '@/lib/library';
import { LibraryError } from '../../../../../src/library-query.mjs';

type Context = { params: Promise<{ variant: string; file: string }> };

// The only door to the image files: a key is served only if the query service says a public
// visitor may see it. Anything else, including odd paths, is a plain 404.
export async function GET(_request: Request, { params }: Context) {
  const { variant, file } = await params;
  let filePath: string;
  try {
    ({ filePath } = query.resolveImage({ access: ACCESS, key: `images/${variant}/${file}` }));
  } catch (error) {
    if (error instanceof LibraryError && error.code === 'unknown_image') return new Response('Not found', { status: 404 });
    throw error;
  }
  const bytes = await fs.readFile(filePath);
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'image/jpeg',
      // The file name is the hash of its bytes, so it never changes.
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
