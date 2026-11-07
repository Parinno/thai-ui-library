// Image storage interface. Every image the run writes goes through one of these.
//   put(key, bytes, contentType) -> Promise<void>
//   get(key)                     -> Promise<Buffer>
//   exists(key)                  -> Promise<boolean>
//   pathOf(key)                  -> local file path (local folder only; the blur worker reads it)
// Implementations: local folder (now), Cloudflare R2 (later, ADR 0001).
import fs from 'node:fs/promises';
import path from 'node:path';

export function createLocalFolderStorage(root) {
  const base = path.resolve(root);
  const fileFor = (key) => {
    const file = path.resolve(base, key);
    if (!file.startsWith(base + path.sep)) throw new Error(`storage key escapes the storage folder: ${key}`);
    return file;
  };
  return {
    async put(key, bytes, _contentType) {
      const file = fileFor(key);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, bytes);
    },
    async get(key) {
      return fs.readFile(fileFor(key));
    },
    async exists(key) {
      return fs.access(fileFor(key)).then(() => true, () => false);
    },
    pathOf(key) {
      return fileFor(key);
    },
  };
}
