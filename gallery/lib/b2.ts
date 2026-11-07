import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { B2Config } from './store-source';

// Read-only access to the published store in Backblaze B2. Keys are relative to the configured prefix;
// a key that could leave the prefix is refused.
export type B2Object = { body: ReadableStream<Uint8Array>; contentLength: number | undefined; etag: string | undefined };

export function createB2Reader(config: B2Config) {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: { accessKeyId: config.keyId, secretAccessKey: config.applicationKey },
    forcePathStyle: true,
  });
  const objectKey = (key: string) => {
    if (key.startsWith('/') || key.split('/').includes('..')) throw new Error(`storage key escapes the storage prefix: ${key}`);
    return config.prefix + key;
  };
  return {
    // The object, or null when the bucket has no such key.
    async get(key: string): Promise<B2Object | null> {
      try {
        const { Body, ContentLength, ETag } = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: objectKey(key) }));
        return { body: Body!.transformToWebStream(), contentLength: ContentLength, etag: ETag };
      } catch (error) {
        if ((error as { name?: string }).name === 'NoSuchKey') return null;
        throw error;
      }
    },
    async getText(key: string): Promise<string> {
      const { Body } = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: objectKey(key) }));
      return Body!.transformToString();
    },
  };
}

export type B2Reader = ReturnType<typeof createB2Reader>;
