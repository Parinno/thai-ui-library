// Image storage interface. Every image the run writes goes through one of these.
//   put(key, bytes, contentType, { cacheControl }?) -> Promise<void>   (the local folder ignores cacheControl)
//   get(key)                     -> Promise<Buffer>
//   exists(key)                  -> Promise<boolean>
//   pathOf(key)                  -> local file path (local folder only; the blur worker reads it; B2 throws)
// Implementations: local folder, Backblaze B2 (ADR 0001, replacing Cloudflare R2).
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, ListObjectVersionsCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { TRIAL_ALLOWANCE_KEY, TRIAL_LIMIT_BYTES } from './cloud-gates.mjs';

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

export class B2CapExceededError extends Error {
  constructor(detail) {
    super(`Backblaze B2 usage cap exceeded (${detail}). Raise the cap in the B2 account, or free space; not retrying.`);
    this.name = 'B2CapExceededError';
  }
}

export const B2_ENV_NAMES = ['B2_BUCKET', 'B2_ENDPOINT', 'B2_REGION', 'B2_KEY_ID', 'B2_APPLICATION_KEY'];

// null when no B2 variable is set (B2 is off); throws when only some are set. B2_MASTER_* is never read.
export function b2ConfigFromEnv(env = process.env) {
  const missing = B2_ENV_NAMES.filter((name) => !env[name]);
  if (missing.length === B2_ENV_NAMES.length) return null;
  if (missing.length) throw new Error(`Backblaze B2 is half configured; missing: ${missing.join(', ')}`);
  return { bucket: env.B2_BUCKET, endpoint: env.B2_ENDPOINT, region: env.B2_REGION, keyId: env.B2_KEY_ID, applicationKey: env.B2_APPLICATION_KEY };
}

// Keys live under `prefix` in the bucket. Besides the interface it offers:
//   list()         -> [{ key, size, md5 }] under the prefix, keys without the prefix
//   bucketBytes()  -> total bytes of every stored version under `sizePrefix` (by default the whole bucket), prefix or
//                     not: B2 bills replaced and hidden versions too
//   remove(key)    -> deletes every stored version of the key, so it stops counting toward storage
function isMissingObject(error) {
  const status = error?.$metadata?.httpStatusCode;
  return error?.name === 'NoSuchKey' || error?.name === 'NotFound' || status === 404;
}

const etagOf = (value) => String(value ?? '').replaceAll('"', '');

export function createB2Storage({ bucket, endpoint, region, keyId, applicationKey, prefix = '', sizePrefix = '' }) {
  const client = new S3Client({
    endpoint, region, credentials: { accessKeyId: keyId, secretAccessKey: applicationKey }, forcePathStyle: true,
    // A cap error is a 403 that will not succeed if repeated. The SDK default of three attempts would triple it.
    maxAttempts: 1,
  });
  const objectKey = (key) => {
    if (key.startsWith('/') || key.split('/').includes('..')) throw new Error(`storage key escapes the storage prefix: ${key}`);
    return prefix + key;
  };
  // A 403 naming a cap is the $0 spending cap; it will not pass on retry.
  async function send(command) {
    try {
      return await client.send(command);
    } catch (error) {
      const text = `${error.name} ${error.Code ?? ''} ${error.message}`;
      if (error.$metadata?.httpStatusCode === 403 && /cap_exceeded/i.test(text)) throw new B2CapExceededError(error.message);
      throw error;
    }
  }
  async function listAll(listPrefix) {
    const objects = [];
    let token;
    do {
      const page = await send(new ListObjectsV2Command({ Bucket: bucket, Prefix: listPrefix, ContinuationToken: token }));
      objects.push(...(page.Contents ?? []));
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return objects;
  }
  return {
    async put(key, bytes, contentType, { cacheControl } = {}) {
      await send(new PutObjectCommand({ Bucket: bucket, Key: objectKey(key), Body: bytes, ContentType: contentType, CacheControl: cacheControl }));
    },
    async get(key) {
      const { Body } = await send(new GetObjectCommand({ Bucket: bucket, Key: objectKey(key) }));
      return Buffer.from(await Body.transformToByteArray());
    },
    async exists(key) {
      const head = await this.head(key);
      return head !== null;
    },
    // ETag only. Null when the bucket has no such key. One call; a cap error throws and is not retried.
    async head(key) {
      try {
        const { ETag } = await send(new HeadObjectCommand({ Bucket: bucket, Key: objectKey(key) }));
        return { etag: etagOf(ETag) };
      } catch (error) {
        if (isMissingObject(error)) return null;
        throw error;
      }
    },
    // Bytes and etag, or null when the key is missing. Callers that already listed the prefix should not use this per key.
    async getObject(key) {
      try {
        const { Body, ETag } = await send(new GetObjectCommand({ Bucket: bucket, Key: objectKey(key) }));
        if (!Body) return null;
        return { bytes: Buffer.from(await Body.transformToByteArray()), etag: etagOf(ETag) };
      } catch (error) {
        if (isMissingObject(error)) return null;
        throw error;
      }
    },
    pathOf(key) {
      throw new Error(`Backblaze B2 storage has no local path (asked for ${key}); use get() or a local folder storage`);
    },
    async remove(key) {
      const Key = objectKey(key);
      const { Versions = [], DeleteMarkers = [] } = await send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: Key }));
      for (const version of [...Versions, ...DeleteMarkers]) {
        if (version.Key === Key) await send(new DeleteObjectCommand({ Bucket: bucket, Key, VersionId: version.VersionId }));
      }
    },
    async list() {
      return (await listAll(prefix)).map((object) => ({ key: object.Key.slice(prefix.length), size: object.Size, md5: object.ETag.replaceAll('"', '') }));
    },
    // A measure of the whole bucket also counts the room a trial is allowed to fill, from the one listing: trial files
    // deleted between two listings could be left out of both counts.
    async bucketBytes() {
      let total = 0;
      let trial = 0;
      let reserved = false;
      let KeyMarker;
      let VersionIdMarker;
      let page;
      do {
        page = await send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: sizePrefix, KeyMarker, VersionIdMarker }));
        for (const { Key, Size } of page.Versions ?? []) {
          total += Size;
          if (Key.startsWith('trial/')) trial += Size;
          if (Key === `trial/state/${TRIAL_ALLOWANCE_KEY}`) reserved = true;
        }
        ({ NextKeyMarker: KeyMarker, NextVersionIdMarker: VersionIdMarker } = page);
      } while (page.IsTruncated);
      return reserved && !sizePrefix ? total + Math.max(0, TRIAL_LIMIT_BYTES - trial) : total;
    },
  };
}

export const md5Of = (bytes) => createHash('md5').update(bytes).digest('hex');
