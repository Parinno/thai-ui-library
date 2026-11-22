#!/usr/bin/env node
// Calls the library's MCP server the way an agent client does: a real MCP client starts scripts/mcp-server.mjs
// as a stdio subprocess, runs one request, and closes it.
//   node .claude/skills/verify/scripts/mcp-call.mjs [--store fixture|live|<dir>] --list
//   node .claude/skills/verify/scripts/mcp-call.mjs [--store ...] <tool> ['{"json":"args"}']
//   node .claude/skills/verify/scripts/mcp-call.mjs [--store ...] --resource <thai-ui-library://... uri>
// Uses this checkout's src/library-query.mjs (not the pinned copy) and the repo's data/ deny lists.
// Prints the result as JSON; image bytes are saved as files and replaced by their size and sha256.
// Evidence: .verify/evidence/<stamp>-mcp-<what>/result.json. Exit 1 when the tool answers with an error.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const STORES = { fixture: path.join(REPO, 'tests/fixtures/library'), live: path.join(os.homedir(), 'thai-ui-library-data/published-sample') };

const args = process.argv.slice(2);
const take = (name) => { const index = args.indexOf(`--${name}`); if (index === -1) return undefined; const [, value] = args.splice(index, 2); return value; };
const storeName = take('store') ?? 'fixture';
const resource = take('resource');
const list = args.includes('--list');
const [tool, rawArgs] = args.filter((arg) => arg !== '--list');
if (!list && !resource && !tool) { console.error('Usage: mcp-call.mjs [--store fixture|live|<dir>] (--list | <tool> [json] | --resource <uri>)'); process.exit(2); }
const storeDir = path.resolve(STORES[storeName] ?? storeName);

const what = list ? 'list' : resource ? 'resource' : tool;
const evidenceDir = path.join(REPO, '.verify/evidence', `${new Date().toISOString().replace(/[:.]/g, '-')}-mcp-${what}`);
fs.mkdirSync(evidenceDir, { recursive: true });

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [path.join(REPO, 'scripts/mcp-server.mjs')],
  cwd: REPO,
  env: {
    PATH: process.env.PATH, HOME: os.homedir(), PUBLISHED_STORE: storeDir,
    LIBRARY_QUERY_MODULE: path.join(REPO, 'src/library-query.mjs'),
    BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: path.join(REPO, 'data/quarantine.txt'),
  },
  stderr: 'pipe',
});
let serverLog = '';
const client = new Client({ name: 'verify-skill', version: '0' });
const connecting = client.connect(transport);
transport.stderr?.on('data', (chunk) => { serverLog += chunk; });
await connecting;

// Base64 blobs are written to files so the printed result stays readable.
let blobs = 0;
const saveBytes = (base64, mimeType) => {
  const bytes = Buffer.from(base64, 'base64');
  const file = `blob-${++blobs}.${(mimeType ?? '').split('/')[1] ?? 'bin'}`;
  fs.writeFileSync(path.join(evidenceDir, file), bytes);
  return { savedAs: file, mimeType, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
};
const readable = (value) => JSON.parse(JSON.stringify(value, (key, field) => {
  if (field && typeof field === 'object' && typeof field.data === 'string' && field.type === 'image') return { type: 'image', ...saveBytes(field.data, field.mimeType) };
  if (field && typeof field === 'object' && typeof field.blob === 'string') return { uri: field.uri, ...saveBytes(field.blob, field.mimeType) };
  return field;
}));

let result;
let failed = false;
try {
  if (list) {
    const { tools } = await client.listTools();
    result = { tools: tools.map((entry) => ({ name: entry.name, inputs: Object.keys(entry.inputSchema.properties ?? {}), readOnly: entry.annotations?.readOnlyHint === true })), resourceTemplates: (await client.listResourceTemplates()).resourceTemplates.map((template) => template.uriTemplate) };
  } else if (resource) {
    result = readable(await client.readResource({ uri: resource }));
  } else {
    const answer = await client.callTool({ name: tool, arguments: rawArgs ? JSON.parse(rawArgs) : {} });
    failed = answer.isError === true;
    result = readable(answer.structuredContent && !failed ? { structuredContent: answer.structuredContent, content: answer.content.filter((part) => part.type !== 'text') } : answer);
  }
} catch (error) {
  failed = true;
  result = { error: { code: error.code, message: error.message } };
}
await client.close();

const record = { request: { store: storeDir, list, tool, args: rawArgs ? JSON.parse(rawArgs) : undefined, resource }, serverLog: serverLog.trim(), failed, result };
fs.writeFileSync(path.join(evidenceDir, 'result.json'), `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify(record, null, 2));
console.error(`Evidence: ${evidenceDir}`);
process.exit(failed ? 1 : 0);
