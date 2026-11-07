// Where the gallery reads the published store from. Exactly one source must be configured; there is no
// default, so a missing setting fails loudly instead of quietly reading some other store.
//   PUBLISHED_STORE            a local folder (development)
//   PUBLISHED_STORE_B2_PREFIX  a prefix in the private Backblaze B2 bucket, e.g. "published/" (hosted),
//                              with B2_BUCKET, B2_ENDPOINT, B2_REGION, B2_KEY_ID and B2_APPLICATION_KEY
export const B2_ENV_NAMES = ['B2_BUCKET', 'B2_ENDPOINT', 'B2_REGION', 'B2_KEY_ID', 'B2_APPLICATION_KEY'] as const;

export type B2Config = { bucket: string; endpoint: string; region: string; keyId: string; applicationKey: string; prefix: string };
export type StoreSource = { kind: 'local'; dir: string } | { kind: 'b2'; config: B2Config };

export function readStoreSource(env: Record<string, string | undefined> = process.env): StoreSource {
  const dir = env.PUBLISHED_STORE;
  const prefix = env.PUBLISHED_STORE_B2_PREFIX;
  if (dir && prefix) throw new Error('Set either PUBLISHED_STORE (a local folder) or PUBLISHED_STORE_B2_PREFIX (Backblaze B2), not both.');
  if (dir) return { kind: 'local', dir };
  if (prefix) {
    const missing = B2_ENV_NAMES.filter((name) => !env[name]);
    if (missing.length) throw new Error(`PUBLISHED_STORE_B2_PREFIX is set, but these Backblaze B2 settings are missing: ${missing.join(', ')}`);
    return {
      kind: 'b2',
      config: {
        bucket: env.B2_BUCKET!, endpoint: env.B2_ENDPOINT!, region: env.B2_REGION!, keyId: env.B2_KEY_ID!, applicationKey: env.B2_APPLICATION_KEY!,
        prefix: prefix.endsWith('/') ? prefix : `${prefix}/`,
      },
    };
  }
  throw new Error('No published store configured. Set PUBLISHED_STORE (a local folder) or PUBLISHED_STORE_B2_PREFIX with the B2_* settings.');
}
