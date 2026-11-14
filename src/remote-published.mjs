// The MCP server's view of the published store.
// library.json is one GET at startup. A later tool call HEADs it at most every five minutes,
// and downloads the body only when the etag changed. There is no timer and no per-image B2 call.
// Image bytes come from the public gallery's CDN. A cap error keeps the library already in memory
// and waits five minutes; an image failure is one request and then an error.
import { readCdnImage, DEFAULT_GALLERY_ORIGIN } from './cdn-image.mjs';

const REVALIDATE_MS = 300_000;

export function createRemoteLibrary({ storage, origin = DEFAULT_GALLERY_ORIGIN, fetchImpl, now = () => Date.now(), revalidateMs = REVALIDATE_MS }) {
  let text = null;
  let etag = '';
  let checkedAt = 0;
  let suppressUntil = 0;
  let refreshing = null;

  async function download() {
    const object = await storage.getObject('library.json');
    if (!object) throw new Error('library.json is not in the bucket');
    text = object.bytes.toString('utf8');
    etag = object.etag;
    checkedAt = now();
    return text;
  }

  return {
    async load() {
      await download();
      return text;
    },
    text() {
      return text;
    },
    // The etag only. A HEAD that finds the same etag must not look like a new library:
    // checkedAt moves, and a stamp that included it would re-parse the whole file.
    stamp() {
      return etag;
    },
    async refreshIfDue() {
      const time = now();
      if (time < suppressUntil) {
        if (text) return text;
        throw new Error('The published library is unavailable after a Backblaze error. Try again shortly.');
      }
      if (text && time - checkedAt < revalidateMs) return text;
      if (refreshing) return refreshing;
      refreshing = (async () => {
        try {
          if (text) {
            const head = await storage.head('library.json');
            if (head?.etag && head.etag === etag) {
              checkedAt = now();
              return text;
            }
          }
          return await download();
        } catch (error) {
          suppressUntil = now() + revalidateMs;
          if (text) return text;
          throw error;
        } finally {
          refreshing = null;
        }
      })();
      return refreshing;
    },
    readImage(key) {
      return readCdnImage(key, { origin, fetchImpl });
    },
  };
}
