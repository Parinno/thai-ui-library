import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { B2Config } from './store-source';

// Read-only access to the published store in Backblaze B2. Keys are relative to the configured prefix;
// a key that could leave the prefix is refused. Only GetObject is used: a HEAD is also a Class B
// transaction, and nothing here lists the bucket.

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
    // The object's bytes, or null when the bucket has no such key. Buffered, not streamed:
    // Vercel caches a finished response, and the data cache stores the bytes.
    async getBytes(key: string): Promise<Uint8Array | null> {
      try {
        const { Body } = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: objectKey(key) }));
        if (!Body) return null;
        return await Body.transformToByteArray();
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    async getText(key: string): Promise<string> {
      try {
        const { Body } = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: objectKey(key) }));
        return Body!.transformToString();
      } catch (error) {
        if (missing(error)) throw new Error(`No such object: ${key}`);
        throw error;
      }
    },
  };
}

export type B2Reader = ReturnType<typeof createB2Reader>;
