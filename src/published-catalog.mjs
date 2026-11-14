// What the published store already holds, in one listing.
// The local directory is staging for files this run writes. Keys already on B2 count as present
// without a HEAD or GET per file. library.json is downloaded only when staging does not have it
// and the listing says the object is there.
import fs from 'node:fs';
import path from 'node:path';
import { createLocalFolderStorage } from './storage.mjs';

export function imageKeysOf(library) {
  if (!library) return [];
  const keys = [];
  for (const screen of library.screens ?? []) {
    for (const version of screen.versions ?? []) {
      if (version.imageKeyFull) keys.push(version.imageKeyFull);
      if (version.imageKeyPublic) keys.push(version.imageKeyPublic);
    }
  }
  for (const product of library.products ?? []) if (product.iconKey) keys.push(product.iconKey);
  return keys;
}

// True when publishing from this listing would drop a library whose files are not local and
// whose keys are not in the listing (wrong prefix, empty bucket, or a failed partial view).
export function listingMissesLibrary(library, listed, storeDir) {
  const keys = imageKeysOf(library);
  if (keys.length === 0 || !listed) return false;
  const local = (key) => fs.existsSync(path.join(storeDir, key));
  if (keys.every(local)) return false;
  if (keys.some((key) => listed.has(key))) return false;
  return true;
}

export async function loadPublishedCatalog(storage) {
  const objects = await storage.list();
  return new Map(objects.map((object) => [object.key, object]));
}

export function readLocalLibrary(storeDir) {
  const file = path.join(storeDir, 'library.json');
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// Local library.json wins: it may be a publish that has not been uploaded yet.
// Otherwise one GET, and only when the listing contains the key. Null when there is no library.
export async function readExistingLibrary({ storeDir, storage = null, listed = null }) {
  const local = readLocalLibrary(storeDir);
  if (local) return local;
  if (!listed || !storage || !listed.has('library.json')) return null;
  const bytes = await storage.get('library.json');
  return JSON.parse(Buffer.from(bytes).toString('utf8'));
}

export async function openPublishedRead({ storage, storeDir }) {
  const listed = await loadPublishedCatalog(storage);
  const existing = await readExistingLibrary({ storeDir, storage, listed });
  return { listed, existing };
}

// Icon files already on B2 count as present. A missing key still falls through to the local file,
// which is where an icon fetched in this run was just written.
export function iconStorageWithCatalog(storeDir, listed) {
  const local = createLocalFolderStorage(storeDir);
  if (!listed) return local;
  return {
    put: (key, bytes, type) => local.put(key, bytes, type),
    get: (key) => local.get(key),
    pathOf: (key) => local.pathOf(key),
    exists: async (key) => listed.has(key) || local.exists(key),
  };
}
