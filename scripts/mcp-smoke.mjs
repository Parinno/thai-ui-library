// Smoke test of the MCP server through a real MCP client (SDK v2, stdio subprocess) against a published store.
// Read only: it never writes the store. Prints one JSON evidence report.
//   node scripts/mcp-smoke.mjs
// Env: PUBLISHED_STORE [~/thai-ui-library-data/published-sample], LIBRARY_QUERY_MODULE, STORAGE_DIR (only to try a
// private raw shot's hash as a public address) [~/thai-ui-library-data/storage].
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { jpegSize } from '../src/capture-ingest.mjs';
import { IMAGE_URI_PREFIX } from '../src/mcp-server.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_ROOT = path.join(os.homedir(), 'thai-ui-library-data');
const storeDir = path.resolve(process.env.PUBLISHED_STORE || path.join(DATA_ROOT, 'published-sample'));
const storageDir = path.resolve(process.env.STORAGE_DIR || path.join(DATA_ROOT, 'storage'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const libraryFile = path.join(storeDir, 'library.json');
const storeFingerprint = () => ({
  libraryJsonSha256: sha256(fs.readFileSync(libraryFile)),
  publicImages: fs.readdirSync(path.join(storeDir, 'images/public')).length,
  fullImages: fs.readdirSync(path.join(storeDir, 'images/full')).length,
});

async function connect(extraEnv = {}) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(REPO_ROOT, 'scripts/mcp-server.mjs')],
    cwd: REPO_ROOT,
    env: { PATH: process.env.PATH, HOME: os.homedir(), PUBLISHED_STORE: storeDir, ...(process.env.LIBRARY_QUERY_MODULE ? { LIBRARY_QUERY_MODULE: process.env.LIBRARY_QUERY_MODULE } : {}), ...extraEnv },
    stderr: 'pipe',
  });
  const sent = [];
  const send = transport.send.bind(transport);
  transport.send = (message, options) => {
    sent.push(message.method ?? `response:${message.id}`);
    return send(message, options);
  };
  let serverLog = '';
  const client = new Client({ name: 'thai-ui-mcp-smoke', version: '0' });
  const connecting = client.connect(transport);
  transport.stderr?.on('data', (chunk) => { serverLog += chunk; });
  await connecting;
  return { client, transport, sent, serverLog: () => serverLog.trim() };
}

const exited = async (pid) => {
  for (let i = 0; i < 50; i++) {
    try { process.kill(pid, 0); } catch { return true; }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
};

const started = Date.now();
const before = storeFingerprint();
const library = JSON.parse(fs.readFileSync(libraryFile, 'utf8'));
const report = { store: storeDir, before };

const { client, transport, sent, serverLog } = await connect();
const call = (name, args = {}) => client.callTool({ name, arguments: args });
const data = (result) => result.structuredContent;
const errorText = (result) => (result.isError ? result.content.map((part) => part.text).join(' ') : null);

report.handshake = {
  firstMessages: sent.slice(0, 2),
  protocolVersion: client.getNegotiatedProtocolVersion(),
  server: client.getServerVersion(),
  capabilities: Object.keys(client.getServerCapabilities() ?? {}),
  serverLog: serverLog(),
};
const { tools } = await client.listTools();
report.tools = tools.map((tool) => ({ name: tool.name, inputs: Object.keys(tool.inputSchema.properties ?? {}), readOnly: tool.annotations?.readOnlyHint === true, strict: tool.inputSchema.additionalProperties === false }));
report.resourceTemplates = (await client.listResourceTemplates()).resourceTemplates.map((template) => template.uriTemplate);
report.listedResources = (await client.listResources()).resources.length;

// What the store holds versus what is servable (page-chrome is never servable).
const ours = library.screens.filter((screen) => screen.publishedBy === 'data-service');
report.storeHolds = {
  screens: library.screens.length,
  fromDataService: ours.length,
  original: library.screens.length - ours.length,
  pageChrome: library.screens.filter((screen) => screen.flavor === 'page-chrome').length,
  versionStates: library.screens.flatMap((screen) => screen.versions).reduce((counts, version) => ({ ...counts, [version.blurState]: (counts[version.blurState] ?? 0) + 1 }), {}),
};

const flavors = data(await call('list_flavors')).flavors;
const products = data(await call('list_products')).products;
const searchAll = data(await call('search_screens', { limit: 1000 }));
const untagged = data(await call('search_screens', { flavor: 'untagged', limit: 1000 }));
report.queries = {
  list_flavors: { count: flavors.length, screenCountSum: flavors.reduce((sum, flavor) => sum + flavor.screenCount, 0), untagged: flavors.find((flavor) => flavor.id === 'untagged')?.screenCount ?? 0 },
  list_products: { count: products.length, ids: products.map((product) => product.id) },
  'search_screens {limit:1000}': { total: searchAll.total, returned: searchAll.returned },
  'search_screens {offset:6, limit:1000}': { returned: data(await call('search_screens', { offset: 6, limit: 1000 })).returned },
  'search_screens {offset:12, limit:5}': { returned: data(await call('search_screens', { offset: 12, limit: 5 })).returned },
  'search_screens {flavor:untagged, limit:1000}': { total: untagged.total, returned: untagged.returned },
  'search_screens {text:"กองทุน"}': { total: data(await call('search_screens', { text: 'กองทุน' })).total },
  'search_screens {limit:0}': errorText(await call('search_screens', { limit: 0 })),
  'get_screen {id:"nope"}': errorText(await call('get_screen', { id: 'nope' })),
  'search_screens {flavor:"nope"}': errorText(await call('search_screens', { flavor: 'nope' })),
};

// One new Screen and one original Screen, end to end: metadata, tool image, resource image.
const sampleScreenId = library.screens.find((screen) => screen.publishedBy !== 'data-service' && screen.flavor !== 'page-chrome').id;
const newScreenId = 'settrade.com__fund-da8eb8e4__mobile__t0';
report.screens = [];
for (const id of [newScreenId, sampleScreenId]) {
  const screen = data(await call('get_screen', { id }));
  const image = await call('get_screen_image', { id });
  const bytes = Buffer.from(image.content[0].data, 'base64');
  const resource = await client.readResource({ uri: screen.imageUrl });
  const entry = library.screens.find((candidate) => candidate.id === id).versions[0];
  report.screens.push({
    id,
    fields: Object.keys(screen),
    imageUrl: screen.imageUrl,
    versions: screen.versions.length,
    source: screen.source,
    image: { mimeType: image.content[0].mimeType, bytes: bytes.length, ...jpegSize(bytes), sha256MatchesAddress: `${sha256(bytes)}.jpg` === screen.imageUrl.slice(IMAGE_URI_PREFIX.length), isStorePublicKey: entry.imageKeyPublic === `images/public/${sha256(bytes)}.jpg` },
    resourceSameBytes: resource.contents[0].blob === image.content[0].data,
  });
}

// Every public image a client can reach is at most 720 px wide.
let widest = 0;
for (const result of searchAll.results) {
  const image = await call('get_screen_image', { id: result.id });
  widest = Math.max(widest, jpegSize(Buffer.from(image.content[0].data, 'base64')).width);
}
report.widestPublicImageAmongSearchResults = widest;

// Things that must be refused.
const newEntry = library.screens.find((screen) => screen.id === newScreenId).versions[0];
const fullSha = newEntry.imageKeyFull.split('/').pop();
const rawShot = fs.existsSync(path.join(storageDir, 'raw')) ? fs.readdirSync(path.join(storageDir, 'raw')).find((name) => name.endsWith('.jpg')) : null;
const deny = {};
for (const [label, uri] of Object.entries({
  'full-res key as public address': `${IMAGE_URI_PREFIX}${fullSha}`,
  'full-res path': `thai-ui-library://images/full/${fullSha}`,
  'private raw shot hash': rawShot ? `${IMAGE_URI_PREFIX}${rawShot}` : null,
  'path traversal (encoded)': `${IMAGE_URI_PREFIX}..%2F..%2Flibrary.json`,
  'path traversal (plain)': `${IMAGE_URI_PREFIX}../../library.json`,
  'file URI': `file://${libraryFile}`,
})) {
  if (!uri) continue;
  try {
    await client.readResource({ uri });
    deny[label] = 'SERVED (unexpected)';
  } catch (error) {
    deny[label] = `refused ${error.code}: ${error.message.slice(0, 60)}`;
  }
}
for (const [label, args] of Object.entries({
  'search_screens + access:"member"': { access: 'member', limit: 1000 },
  'get_screen + access:"member"': { id: newScreenId, access: 'member' },
  'search_screens + filePath': { filePath: libraryFile },
})) {
  const tool = label.split(' ')[0];
  const result = await call(tool, args);
  deny[label] = result.isError ? `refused: ${errorText(result).slice(0, 80)}` : 'ACCEPTED (unexpected)';
}
deny['any full-res key in any result'] = JSON.stringify([searchAll, untagged]).includes('images/full') ? 'FOUND (unexpected)' : 'none';
report.deny = deny;

await client.close();
report.serverExitedAfterClose = await exited(transport.pid);

// The same live store with a temporary blocklist: a blocked host disappears from every answer, nothing is written.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-mcp-smoke-'));
fs.writeFileSync(path.join(scratch, 'blocklist.txt'), 'settrade.com\n');
fs.writeFileSync(path.join(scratch, 'quarantine.txt'), 'set.or.th\n');
const blocked = await connect({ BLOCKLIST: path.join(scratch, 'blocklist.txt'), QUARANTINE: path.join(scratch, 'quarantine.txt') });
const blockedCall = (name, args = {}) => blocked.client.callTool({ name, arguments: args });
report.withTemporaryBlocklist = {
  lists: { blocklist: ['settrade.com'], quarantine: ['set.or.th'] },
  'search_screens total': data(await blockedCall('search_screens', { limit: 1000 })).total,
  'untagged total': data(await blockedCall('search_screens', { flavor: 'untagged' })).total,
  products: data(await blockedCall('list_products')).products.map((product) => product.id),
  [`get_screen ${newScreenId}`]: (await blockedCall('get_screen', { id: newScreenId })).content[0].text.slice(0, 60),
  [`resource of ${newScreenId}`]: await blocked.client.readResource({ uri: report.screens[0].imageUrl }).then(() => 'SERVED (unexpected)', (error) => `refused ${error.code}`),
};
await blocked.client.close();
fs.rmSync(scratch, { recursive: true, force: true });

report.after = storeFingerprint();
report.storeUnchanged = JSON.stringify(report.before) === JSON.stringify(report.after);
report.ms = Date.now() - started;
console.log(JSON.stringify(report, null, 1));
