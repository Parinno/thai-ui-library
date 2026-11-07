// The library's MCP server over stdio: an MCP client starts it as a subprocess and talks on stdin/stdout.
// It opens no port, and exits when the client closes stdin. Logs go to stderr only.
//   node scripts/mcp-server.mjs
// Env (names only; defaults in brackets):
//   PUBLISHED_STORE        the store the gallery reads, read only [~/thai-ui-library-data/published-sample]
//   LIBRARY_QUERY_MODULE   gallery-mvp src/library-query.mjs, pinned [~/thai-ui-library-data/tooling/library-query-e4546fc/src/library-query.mjs]
//   BLOCKLIST, QUARANTINE  comma-separated domain list files; listed hosts are never served
//                          [main checkout's data/blocklist.txt and data/quarantine.txt, this repo's, and the collector's
//                           ~/thai-ui-library-data/state/quarantine.txt]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { createLibrarySource, createMcpServer, loadLibraryQuery } from '../src/mcp-server.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const DATA_ROOT = path.join(HOME, 'thai-ui-library-data');
const list = (value, fallback) => (value ? value.split(',') : fallback).map((file) => path.resolve(file));

const storeDir = path.resolve(process.env.PUBLISHED_STORE || path.join(DATA_ROOT, 'published-sample'));
const queryModule = process.env.LIBRARY_QUERY_MODULE || path.join(DATA_ROOT, 'tooling/library-query-e4546fc/src/library-query.mjs');
const denyListFiles = [
  ...list(process.env.BLOCKLIST, [path.join(HOME, 'thai-ui-library/data/blocklist.txt'), path.join(REPO_ROOT, 'data/blocklist.txt')]),
  ...list(process.env.QUARANTINE, [path.join(HOME, 'thai-ui-library/data/quarantine.txt'), path.join(REPO_ROOT, 'data/quarantine.txt'), path.join(DATA_ROOT, 'state/quarantine.txt')]),
];
const { version } = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));

const libraryQuery = await loadLibraryQuery(queryModule);
const current = createLibrarySource({ storeDir, libraryQuery, denyListFiles });
const { library } = current(); // fail fast on a missing or broken store
console.error(`[mcp] thai-ui-library: ${library.screens.length} Screens in ${storeDir} (generated ${library.generatedAt}), access public, stdio`);

const server = createMcpServer({ current, storeDir, version: version ?? '0.0.0' });
// The transport closes when stdin ends; with nothing else holding the event loop, the process exits.
await server.connect(new StdioServerTransport());
