// Runs the built gallery as Vercel does, one process at a time, against a Backblaze that can be told to refuse reads.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const support = path.dirname(fileURLToPath(import.meta.url));
const gallery = path.join(support, '../..');
const bucket = 'library';

// Backblaze's own answer once the daily cap is used up, as a capture run logged it (issue #84).
const capExceeded = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Error><Code>AccessDenied</Code>'
  + '<Message>Cannot download file, download bandwidth or transaction (Class B) cap exceeded.</Message></Error>';

export async function startBackblaze(libraryFile) {
  const library = fs.readFileSync(libraryFile);
  const etag = `"${createHash('md5').update(library).digest('hex')}"`;
  const storage = { refusesReads: false, refused: 0, downloads: 0 };
  const server = http.createServer((request, response) => {
    if (storage.refusesReads) {
      storage.refused++;
      response.writeHead(403, { 'Content-Type': 'application/xml' });
      return response.end(request.method === 'HEAD' ? undefined : capExceeded);
    }
    if (new URL(request.url, 'http://backblaze').pathname !== `/${bucket}/published/library.json`) return response.writeHead(404).end();
    response.writeHead(200, { ETag: etag, 'Content-Length': library.length });
    if (request.method === 'HEAD') return response.end();
    storage.downloads++;
    return response.end(library);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  storage.url = `http://127.0.0.1:${server.address().port}`;
  storage.stop = () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); });
  return storage;
}

const storeSettings = (storage) => ({
  PUBLISHED_STORE_B2_PREFIX: 'published/', B2_BUCKET: bucket, B2_ENDPOINT: storage.url, B2_REGION: 'us-west-004',
  B2_KEY_ID: 'read-only', B2_APPLICATION_KEY: 'not-a-real-key',
});

// The step of a Vercel build that saves the library in the deployment, run in `folder` instead of gallery/ when given.
export function saveLibraryInBuild({ storage, folder = gallery, environment = 'production' }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(gallery, 'scripts/save-library.mjs')], {
      cwd: folder, env: { ...process.env, VERCEL_ENV: environment, ...storeSettings(storage) }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => { log += data; });
    child.on('close', (code) => resolve({ code, log }));
  });
}

// One new server process. It shares nothing with an earlier one but the folder that holds the shared cache.
export async function startGallery({ storage, sharedCache, clockAheadMs = 0 }) {
  if (!fs.existsSync(path.join(gallery, '.next/BUILD_ID'))) throw new Error('No production build. Run `npm run build` in gallery/ first.');
  const { PUBLISHED_STORE: _localStore, ...env } = process.env;
  const child = spawn(process.execPath, [
    '--import', pathToFileURL(path.join(support, 'vercel-runtime.mjs')).href,
    path.join(gallery, 'node_modules/next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', '0',
  ], {
    cwd: gallery,
    env: {
      ...env, VERCEL: '1', SHARED_CACHE_DIR: sharedCache, CLOCK_AHEAD_MS: String(clockAheadMs),
      ...storeSettings(storage),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const log = [];
  child.stderr.on('data', (data) => log.push(String(data)));
  const exited = once(child, 'exit');
  const ready = (async () => {
    let url;
    for await (const line of createInterface({ input: child.stdout })) {
      log.push(`${line}\n`);
      url ??= line.match(/Local:\s+(http:\S+)/)?.[1];
      if (url && line.includes('Ready')) return url;
    }
    throw new Error(`The gallery did not start:\n${log.join('')}`);
  })();
  const url = await ready;
  child.stdout.on('data', (data) => log.push(String(data)));
  return {
    url,
    log,
    async stop() {
      child.kill();
      await exited;
    },
  };
}
