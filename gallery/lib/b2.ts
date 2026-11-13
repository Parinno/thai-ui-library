import { GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { B2Config } from './store-source';

// Read-only access to the published store in Backblaze B2. Keys are relative to the configured prefix;
// a key that could leave the prefix is refused. Nothing here lists the bucket.
// HeadObject is used only to see whether library.json changed. It is a Class B transaction
// but it does not download the body. GetObject is the download.

export function createB2Reader(config: B2Config) {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: { accessKeyId: config.keyId, secretAccessKey: config.applicationKey },
    forcePathStyle: true,
    // A failed download still counts as a Class B transaction. The default of
    // three attempts would spend three of them on a cap error.
    maxAttempts: 1,
  });
  const objectKey = (key: string) => {
    if (key.startsWith('/') || key.split('/').includes('..')) throw new Error(`storage key escapes the storage prefix: ${key}`);
    return config.prefix + key;
  };
  const missing = (error: unknown) => {
    const named = error as { name?: string; $metadata?: { httpStatusCode?: number } };
    return named.name === 'NoSuchKey' || named.name === 'NotFound' || named.$metadata?.httpStatusCode === 404;
  };
  return {
    // ETag only. Null when the bucket has no such key.
    async head(key: string): Promise<{ etag: string } | null> {
      try {
        const { ETag } = await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: objectKey(key) }));
        return { etag: ETag ?? '' };
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    // The object's bytes, or null when the bucket has no such key. Buffered so the
    // response can be stored and so Vercel's CDN can cache the image route.
    async getObject(key: string): Promise<{ bytes: Uint8Array; etag: string } | null> {
      try {
        const { Body, ETag } = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: objectKey(key) }));
        if (!Body) return null;
        return { bytes: await Body.transformToByteArray(), etag: ETag ?? '' };
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
  };
}

export type B2Reader = ReturnType<typeof createB2Reader>;
