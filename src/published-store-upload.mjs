// Copies the published store (library.json + images/) to Backblaze B2 under a prefix.
// Images go first, and only those not already there (keys are sha256 of the bytes, so same key = same bytes).
// library.json goes last, so a reader never sees a library that points at missing images.
import fs from 'node:fs';
import path from 'node:path';
import { FREE_TIER_LIMIT_BYTES, TRIAL_LIMIT_BYTES } from './cloud-gates.mjs';
import { md5Of } from './storage.mjs';

export const IMAGE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const LIBRARY_CACHE_CONTROL = 'public, max-age=300';
const UPLOAD_PARALLELISM = 8;
const CONTENT_TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function imageFiles(storeDir) {
  const root = path.join(storeDir, 'images');
  // Staging may hold no images yet: everything already published lives on B2, and this run wrote nothing new.
  if (!fs.existsSync(root)) return [];
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && !entry.name.startsWith('.')) found.push({ key: path.relative(storeDir, file).split(path.sep).join('/'), file });
    }
  };
  walk(path.join(storeDir, 'images'));
  return found.map((image) => ({ ...image, size: fs.statSync(image.file).size }));
}

async function inParallel(items, work) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(UPLOAD_PARALLELISM, items.length) }, async () => {
    while (next < items.length) await work(items[next++]);
  }));
}

// `storage` is a B2 storage already scoped to the prefix. Throws before uploading anything if the bucket would pass the limit.
// `listed` is the prefix listing from this run. Pass it to avoid a second ListObjects; newly uploaded keys are added to it
// so a later cleanup sees them. Nothing already in the bucket is deleted. `extraBytes` is what the caller writes besides.
export async function uploadPublishedStore({ storage, storeDir, limitBytes = FREE_TIER_LIMIT_BYTES, listed = null, beforeLibrary = null, extraBytes = 0 }) {
  const libraryFile = path.join(storeDir, 'library.json');
  if (!fs.existsSync(libraryFile)) throw new Error(`no library.json in ${storeDir}; publish first`);
  const library = fs.readFileSync(libraryFile);
  const there = listed ?? new Map((await storage.list()).map((object) => [object.key, object]));

  const local = imageFiles(storeDir);
  const missing = local.filter((image) => !there.has(image.key));
  const libraryChanged = there.get('library.json')?.md5 !== md5Of(library);
  const newBytes = missing.reduce((sum, image) => sum + image.size, 0) + (libraryChanged ? library.length : 0) + extraBytes;

  // A trial is granted room for twice its share. An upload already past this check when that happens must fit in the
  // half the trial does not use.
  if (newBytes > TRIAL_LIMIT_BYTES) throw new Error(`refusing to upload: this upload adds ${newBytes} bytes, one upload may add ${TRIAL_LIMIT_BYTES}`);

  const bucketBytes = await storage.bucketBytes();
  if (bucketBytes + newBytes > limitBytes) {
    throw new Error(`refusing to upload: bucket holds ${bucketBytes} bytes, this upload adds ${newBytes}, limit is ${limitBytes} bytes`);
  }

  await inParallel(missing, async (image) => {
    await storage.put(image.key, fs.readFileSync(image.file), CONTENT_TYPES[path.extname(image.key)] ?? 'application/octet-stream', { cacheControl: IMAGE_CACHE_CONTROL });
    there.set(image.key, { key: image.key, size: image.size, md5: there.get(image.key)?.md5 ?? '' });
  });
  // Runs once every image is up and before readers can see the new library.
  await beforeLibrary?.();
  if (libraryChanged) {
    await storage.put('library.json', library, 'application/json', { cacheControl: LIBRARY_CACHE_CONTROL });
    there.set('library.json', { key: 'library.json', size: library.length, md5: md5Of(library) });
  }

  const stillMissing = local.filter((image) => !there.has(image.key));
  if (stillMissing.length) {
    const sample = stillMissing.slice(0, 3).map((image) => image.key).join(', ');
    throw new Error(`refusing to finish the upload: ${stillMissing.length} staged image(s) are not on B2 (${sample}). Cleanup will not run.`);
  }

  return {
    imagesInStore: local.length,
    imagesUploaded: missing.length,
    imagesAlreadyThere: local.length - missing.length,
    bytesUploaded: newBytes,
    libraryUploaded: libraryChanged,
    bucketBytesBefore: bucketBytes,
  };
}
