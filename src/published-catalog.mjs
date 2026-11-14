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

// Keys from the current library that are neither in the listing nor in the staging directory.
// One missing key is enough to refuse a publish: a partial listing must not shrink library.json.
export function keysMissingFromStore(library, listed, storeDir) {
  const local = (key) => fs.existsSync(path.join(storeDir, key));
  return imageKeysOf(library).filter((key) => !listed?.has(key) && !local(key));
}

// True when publishing from this listing would drop any key the current library already names,
// unless that file is still in the staging directory (a publish that has not uploaded yet).
export function listingMissesLibrary(library, listed, storeDir) {
  if (!listed || imageKeysOf(library).length === 0) return false;
  return keysMissingFromStore(library, listed, storeDir).length > 0;
}

// Image keys currently in the staging directory, relative to it (images/full/<sha>.jpg).
export function stagedImageKeys(storeDir) {
  const root = path.join(storeDir, 'images');
  if (!fs.existsSync(root)) return [];
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && !entry.name.startsWith('.')) found.push(path.relative(storeDir, file).split(path.sep).join('/'));
    }
  };
  walk(root);
  return found;
}

export function stagedKeysMissingFromListing(storeDir, listed) {
  return stagedImageKeys(storeDir).filter((key) => !listed.has(key));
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
  if (local) return { library: local, source: 'staging' };
  if (!listed || !storage || !listed.has('library.json')) return { library: null, source: 'none' };
  const bytes = await storage.get('library.json');
  return { library: JSON.parse(Buffer.from(bytes).toString('utf8')), source: 'b2' };
}

export async function openPublishedRead({ storage, storeDir }) {
  const listed = await loadPublishedCatalog(storage);
  const { library: existing, source: librarySource } = await readExistingLibrary({ storeDir, storage, listed });
  return { listed, existing, librarySource };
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
