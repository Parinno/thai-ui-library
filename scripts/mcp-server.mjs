// The library's MCP server over stdio: an MCP client starts it as a subprocess and talks on stdin/stdout.
// It opens no port, and exits when the client closes stdin. Logs go to stderr only.
//   node scripts/mcp-server.mjs
// Env (names only; defaults in brackets):
//   B2_BUCKET, B2_ENDPOINT, B2_REGION, B2_KEY_ID, B2_APPLICATION_KEY
//                          when all five are set, library.json is read from Backblaze (prefix B2_PREFIX or
//                          PUBLISHED_STORE_B2_PREFIX, default published/) and images from the public gallery CDN.
//                          PUBLISHED_STORE is ignored in that mode. Use the read-only key
//                          (thai-ui-library-vercel-ro), not the Mac write key in the data-service .env.
//                          DATA_SERVICE_ENV_FILE is loaded only when you point it at a file that holds the
//                          read-only key. The data-service file holds the write key; do not use it here.
//   PUBLISHED_STORE        local folder, only when B2 is not configured [~/thai-ui-library-data/published-sample]
//   GALLERY_ORIGIN         CDN origin for images [https://thai-ui-library.vercel.app]
//   LIBRARY_QUERY_MODULE   gallery-ia src/library-query.mjs, pinned [~/thai-ui-library-data/tooling/library-query-16397a8bf233/src/library-query.mjs]
//   BLOCKLIST, QUARANTINE  comma-separated domain list files; listed hosts are never served
//                          [main checkout's data/blocklist.txt and data/quarantine.txt, this repo's, and the collector's
//                           ~/thai-ui-library-data/state/quarantine.txt]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { loadEnvFileFromEnv } from '../src/env-file.mjs';
import { b2ConfigFromEnv, createB2Storage } from '../src/storage.mjs';
import { createRemoteLibrary } from '../src/remote-published.mjs';
import { createLibrarySource, createMcpServer, loadLibraryQuery } from '../src/mcp-server.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const DATA_ROOT = path.join(HOME, 'thai-ui-library-data');
const list = (value, fallback) => (value ? value.split(',') : fallback).map((file) => path.resolve(file));

loadEnvFileFromEnv();

const queryModule = process.env.LIBRARY_QUERY_MODULE || path.join(DATA_ROOT, 'tooling/library-query-16397a8bf233/src/library-query.mjs');
const denyListFiles = [
  ...list(process.env.BLOCKLIST, [path.join(HOME, 'thai-ui-library/data/blocklist.txt'), path.join(REPO_ROOT, 'data/blocklist.txt')]),
  ...list(process.env.QUARANTINE, [path.join(HOME, 'thai-ui-library/data/quarantine.txt'), path.join(REPO_ROOT, 'data/quarantine.txt'), path.join(DATA_ROOT, 'state/quarantine.txt')]),
];
const { version } = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));

const libraryQuery = await loadLibraryQuery(queryModule);

let b2Config = null;
try {
  b2Config = b2ConfigFromEnv();
} catch (error) {
  console.error(`[mcp] ${error.message}`);
  process.exit(1);
}

let current;
let server;
if (b2Config) {
  const prefix = process.env.B2_PREFIX || process.env.PUBLISHED_STORE_B2_PREFIX || 'published/';
  const normalized = prefix.endsWith('/') ? prefix : `${prefix}/`;
  const remote = createRemoteLibrary({
    storage: createB2Storage({ ...b2Config, prefix: normalized }),
    ...(process.env.GALLERY_ORIGIN ? { origin: process.env.GALLERY_ORIGIN } : {}),
  });
  try {
    await remote.load();
  } catch (error) {
    console.error(`[mcp] ${error.message}`);
    process.exit(1);
  }
  current = createLibrarySource({ libraryQuery, denyListFiles, remote });
  const { library } = current();
  console.error(`[mcp] thai-ui-library: ${library.screens.length} Sections from b2:${normalized}library.json (generated ${library.generatedAt}), images via the gallery CDN, stdio`);
  server = createMcpServer({
    current,
    readRemote: (key) => remote.readImage(key),
    beforeRead: () => remote.refreshIfDue(),
    version: version ?? '0.0.0',
  });
} else {
  const storeDir = path.resolve(process.env.PUBLISHED_STORE || path.join(DATA_ROOT, 'published-sample'));
  if (!fs.existsSync(path.join(storeDir, 'library.json'))) {
    console.error(`[mcp] no library.json in ${storeDir}. Set B2_BUCKET, B2_ENDPOINT, B2_REGION, B2_KEY_ID and B2_APPLICATION_KEY to read the published store on Backblaze.`);
    process.exit(1);
  }
  current = createLibrarySource({ storeDir, libraryQuery, denyListFiles });
  const { library } = current(); // fail fast on a missing or broken store
  console.error(`[mcp] thai-ui-library: ${library.screens.length} Sections in ${storeDir} (generated ${library.generatedAt}), stdio`);
  server = createMcpServer({ current, storeDir, version: version ?? '0.0.0' });
}
// The transport closes when stdin ends; with nothing else holding the event loop, the process exits.
await server.connect(new StdioServerTransport());
