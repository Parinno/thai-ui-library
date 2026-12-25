// Counts what a run downloads from the bucket, by key, since Backblaze caps a day's downloads (issue #84).
// Wraps a store: get and getObject are counted, everything else passes through.
export function countDownloads(store, tally, prefix = '') {
  const add = (key, bytes) => { if (bytes) tally.set(prefix + key, (tally.get(prefix + key) ?? 0) + bytes.length); };
  return {
    ...store,
    async get(key) { const bytes = await store.get(key); add(key, bytes); return bytes; },
    async getObject(key) { const object = await store.getObject(key); add(key, object?.bytes); return object; },
  };
}

const MIB = 1024 ** 2;

// "12.3 MiB from the bucket: published/library.json 11.0, ..." with the largest first.
export function describeDownloads(tally) {
  const total = [...tally.values()].reduce((sum, bytes) => sum + bytes, 0);
  const parts = [...tally].sort(([, a], [, b]) => b - a).map(([key, bytes]) => `${key} ${(bytes / MIB).toFixed(2)}`);
  return `downloaded ${(total / MIB).toFixed(2)} MiB from the bucket${parts.length ? `: ${parts.join(', ')} (MiB)` : ''}`;
}
