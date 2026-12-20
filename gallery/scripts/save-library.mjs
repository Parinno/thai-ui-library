// Runs before `next build`: puts the published library.json in the build, for pages to open from while Backblaze
// refuses reads. Only a build that will read from Backblaze needs it.
import { createB2Reader } from '../lib/b2.ts';
import { readBuiltLibrary, writeBuiltLibrary } from '../lib/built-library.ts';
import { readStoreSource } from '../lib/store-source.ts';

if (process.env.PUBLISHED_STORE_B2_PREFIX) await saveLibrary(createB2Reader(readStoreSource().config));

async function saveLibrary(backblaze) {
  const last = await readBuiltLibrary();
  try {
    if (last && (await backblaze.head('library.json'))?.etag === last.etag) {
      console.log('The library has not changed since the last build.');
      return;
    }
    const object = await backblaze.getObject('library.json');
    if (!object) throw new Error('library.json is not in the bucket');
    await writeBuiltLibrary({ etag: object.etag, storedAt: Date.now(), text: Buffer.from(object.bytes).toString('utf8') });
    console.log('Saved the published library in this build.');
  } catch (error) {
    if (last) {
      console.warn(`Backblaze did not give the library (${error.message}). This build keeps the copy saved ${new Date(last.storedAt).toISOString()}.`);
    } else if (process.env.VERCEL_ENV === 'production') {
      // Failing keeps the live deployment, which may have a copy. Going live without one would answer 500.
      throw new Error('Backblaze did not give the library and no earlier build saved one. Redeploy when it answers.', { cause: error });
    } else {
      console.warn(`Backblaze did not give the library (${error.message}). Pages of this build cannot open until it does.`);
    }
  }
}
