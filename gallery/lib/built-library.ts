import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';

// The copy of library.json that a deployment carries. Vercel may drop what its shared cache holds at any time, and a
// new server process then has nothing to show while Backblaze refuses reads.
//
// It sits in the repository's .vercel/cache because Vercel restores that folder before the next build, so a build that
// Backblaze refuses still has the last copy. next.config.ts names the file, or it would be left out of the deployment;
// Next.js leaves out anything in .next, so .next/cache would not do.
export const BUILT_LIBRARY_FILE = '../.vercel/cache/published-library/library.json.gz';

export type BuiltLibrary = { etag: string; storedAt: number; text: string };

export async function readBuiltLibrary(): Promise<BuiltLibrary | undefined> {
  try {
    const file = await fs.readFile(path.join(process.cwd(), BUILT_LIBRARY_FILE));
    return JSON.parse((await promisify(gunzip)(file)).toString('utf8')) as BuiltLibrary;
  } catch (error) {
    // An unreadable copy counts as none: the library is then downloaded, which also replaces it at the next build.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Could not read the library saved in this build:', (error as Error).message);
    return undefined;
  }
}

export async function writeBuiltLibrary(library: BuiltLibrary) {
  const file = path.join(process.cwd(), BUILT_LIBRARY_FILE);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, await promisify(gzip)(JSON.stringify(library)));
}
