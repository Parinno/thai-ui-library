// Smoke test of the MCP server through a real MCP client (SDK v2, stdio subprocess) against a published store.
// Read only: it never writes the store. Prints one JSON evidence report.
//   node scripts/mcp-smoke.mjs
// Sample ids and the temporary deny lists are picked from the store, so the test fixture works:
//   PUBLISHED_STORE=tests/fixtures/library LIBRARY_QUERY_MODULE=src/library-query.mjs node scripts/mcp-smoke.mjs
// Env: PUBLISHED_STORE (a local folder; this smoke compares bytes on disk and does not use B2),
// LIBRARY_QUERY_MODULE, STORAGE_DIR (only to try a private raw shot's hash as an image address)
// [~/thai-ui-library-data/storage]. The MCP server itself reads B2 when the B2_* settings are set.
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

// What the store holds (its `screens` list holds Section records) versus what is servable (page-chrome is never servable).
const ours = library.screens.filter((section) => section.publishedBy === 'data-service');
report.storeHolds = {
  sections: library.screens.length,
  fromDataService: ours.length,
  original: library.screens.length - ours.length,
  pageChrome: library.screens.filter((section) => section.flavor === 'page-chrome').length,
  versionStates: library.screens.flatMap((section) => section.versions).reduce((counts, version) => ({ ...counts, [version.blurState]: (counts[version.blurState] ?? 0) + 1 }), {}),
};

const flavors = data(await call('list_flavors')).flavors;
const products = data(await call('list_products')).products;
const searchAll = data(await call('search_sections', { limit: 100000 }));
// A store without the untagged Flavor (the test fixture) answers with an error; report that instead.
const untaggedResult = await call('search_sections', { flavor: 'untagged', limit: 100000 });
const untagged = data(untaggedResult) ?? { total: errorText(untaggedResult), returned: 0 };
const screens = data(await call('list_screens'));
const flows = data(await call('list_flows')).flows;
report.queries = {
  list_flavors: { count: flavors.length, sectionCountSum: flavors.reduce((sum, flavor) => sum + flavor.sectionCount, 0), untagged: flavors.find((flavor) => flavor.id === 'untagged')?.sectionCount ?? 0 },
  list_products: { count: products.length, pageCountSum: products.reduce((sum, product) => sum + product.pageCount, 0), sectionCountSum: products.reduce((sum, product) => sum + product.sectionCount, 0), kinds: [...new Set(products.flatMap((product) => product.kinds))], withIcon: products.filter((product) => product.iconUrl).length, fields: Object.keys(products[0]) },
  'list_products {kind:"mobile-app"}': { count: data(await call('list_products', { kind: 'mobile-app' })).products.length },
  'search_sections {limit:100000}': { total: searchAll.total, returned: searchAll.returned },
  'search_sections {offset:6, limit:100000}': { returned: data(await call('search_sections', { offset: 6, limit: 100000 })).returned },
  'search_sections {offset:12, limit:5}': { returned: data(await call('search_sections', { offset: 12, limit: 5 })).returned },
  'search_sections {flavor:untagged, limit:100000}': { total: untagged.total, returned: untagged.returned },
  'search_sections {text:"กองทุน"}': { total: data(await call('search_sections', { text: 'กองทุน' })).total },
  'list_screens': { total: screens.total, sectionsInScreens: screens.screens.reduce((sum, screen) => sum + screen.sectionCount, 0), viewports: [...new Set(screens.screens.map((screen) => screen.viewport))] },
  'list_flows': { count: flows.length },
  'search_sections {limit:0}': errorText(await call('search_sections', { limit: 0 })),
  'get_section {id:"nope"}': errorText(await call('get_section', { id: 'nope' })),
  'get_screen {id:"nope"}': errorText(await call('get_screen', { id: 'nope' })),
  'get_flow {id:"nope"}': errorText(await call('get_flow', { id: 'nope' })),
  'search_sections {flavor:"nope"}': errorText(await call('search_sections', { flavor: 'nope' })),
};

// One Screen end to end, then one new Section and one original Section: metadata, tool image, resource image.
const sampleScreen = screens.screens.find((screen) => screen.sectionCount > 1) ?? screens.screens[0];
report.screen = { ...data(await call('get_screen', { id: sampleScreen.id })), sections: undefined, sectionIds: sampleScreen.sections.map((section) => section.id) };
// Sample ids come from what the server says it serves, so this runs on any store, the test fixture included.
const servable = searchAll.results.map((result) => library.screens.find((section) => section.id === result.id));
const newSectionId = (servable.find((section) => section.publishedBy === 'data-service') ?? servable[0]).id;
const sampleSectionId = (servable.find((section) => section.publishedBy !== 'data-service' && section.id !== newSectionId) ?? servable.find((section) => section.id !== newSectionId)).id;
const blockedHost = library.screens.find((section) => section.id === newSectionId).productId;
const quarantinedHost = products.map((product) => product.id).find((id) => id !== blockedHost);
report.sections = [];
for (const id of [newSectionId, sampleSectionId]) {
  const section = data(await call('get_section', { id }));
  const image = await call('get_section_image', { id });
  const bytes = Buffer.from(image.content[0].data, 'base64');
  const resource = await client.readResource({ uri: section.imageUrl });
  const entry = library.screens.find((candidate) => candidate.id === id).versions[0];
  report.sections.push({
    id,
    fields: Object.keys(section),
    imageUrl: section.imageUrl,
    versions: section.versions.length,
    source: section.source,
    size: section.size,
    image: { mimeType: image.content[0].mimeType, bytes: bytes.length, ...jpegSize(bytes), sha256MatchesAddress: `${sha256(bytes)}.jpg` === section.imageUrl.slice(`${IMAGE_URI_PREFIX}full/`.length), isStoreFullKey: entry.imageKeyFull === `images/full/${sha256(bytes)}.jpg`, matchesStoredSize: entry.width === jpegSize(bytes).width && entry.height === jpegSize(bytes).height },
    resourceSameBytes: resource.contents[0].blob === image.content[0].data,
  });
}

// A product icon through the resource, byte for byte against the store.
const iconProduct = products.find((product) => product.iconUrl);
if (iconProduct) {
  const icon = (await client.readResource({ uri: iconProduct.iconUrl })).contents[0];
  const stored = fs.readFileSync(path.join(storeDir, 'images/icons', iconProduct.iconUrl.split('/').pop()));
  report.icon = { product: iconProduct.id, iconUrl: iconProduct.iconUrl, mimeType: icon.mimeType, sameBytes: icon.blob === stored.toString('base64'), width: iconProduct.iconWidth, height: iconProduct.iconHeight };
}

// Every image a client can reach through a search result is the stored full-resolution file.
let widest = 0;
let notFull = 0;
for (const result of searchAll.results) {
  const image = await call('get_section_image', { id: result.id });
  const size = jpegSize(Buffer.from(image.content[0].data, 'base64'));
  widest = Math.max(widest, size.width);
  if (!result.imageUrl.startsWith(`${IMAGE_URI_PREFIX}full/`)) notFull++;
}
report.imagesAmongSearchResults = { count: searchAll.results.length, widest, notFullAddress: notFull };

// Things that must be refused.
const newEntry = library.screens.find((section) => section.id === newSectionId).versions[0];
const publicSha = newEntry.imageKeyPublic.split('/').pop();
const rawShot = fs.existsSync(path.join(storageDir, 'raw')) ? fs.readdirSync(path.join(storageDir, 'raw')).find((name) => name.endsWith('.jpg')) : null;
const deny = {};
for (const [label, uri] of Object.entries({
  '720 px variant (images/public)': `${IMAGE_URI_PREFIX}public/${publicSha}`,
  '720 px variant under images/full': `${IMAGE_URI_PREFIX}full/${publicSha}`,
  'private raw shot hash': rawShot ? `${IMAGE_URI_PREFIX}full/${rawShot}` : null,
  'path traversal (encoded)': `${IMAGE_URI_PREFIX}full/..%2F..%2Flibrary.json`,
  'path traversal (plain)': `${IMAGE_URI_PREFIX}full/../../library.json`,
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
  'search_sections + access:"member"': { access: 'member', limit: 1000 },
  'get_section + access:"member"': { id: newSectionId, access: 'member' },
  'search_sections + filePath': { filePath: libraryFile },
})) {
  const tool = label.split(' ')[0];
  const result = await call(tool, args);
  deny[label] = result.isError ? `refused: ${errorText(result).slice(0, 80)}` : 'ACCEPTED (unexpected)';
}
deny['any store key in any result'] = JSON.stringify([searchAll, untagged, screens]).includes('"images/') ? 'FOUND (unexpected)' : 'none';
report.deny = deny;

await client.close();
report.serverExitedAfterClose = await exited(transport.pid);

// The same live store with a temporary blocklist: a blocked host disappears from every answer, nothing is written.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-mcp-smoke-'));
fs.writeFileSync(path.join(scratch, 'blocklist.txt'), `${blockedHost}\n`);
fs.writeFileSync(path.join(scratch, 'quarantine.txt'), `${quarantinedHost}\n`);
const blocked = await connect({ BLOCKLIST: path.join(scratch, 'blocklist.txt'), QUARANTINE: path.join(scratch, 'quarantine.txt') });
const blockedCall = (name, args = {}) => blocked.client.callTool({ name, arguments: args });
report.withTemporaryBlocklist = {
  lists: { blocklist: [blockedHost], quarantine: [quarantinedHost] },
  'search_sections total': data(await blockedCall('search_sections', { limit: 100000 })).total,
  'untagged total': await blockedCall('search_sections', { flavor: 'untagged' }).then((result) => data(result)?.total ?? errorText(result)),
  products: data(await blockedCall('list_products')).products.map((product) => product.id),
  [`get_section ${newSectionId}`]: (await blockedCall('get_section', { id: newSectionId })).content[0].text.slice(0, 60),
  [`resource of ${newSectionId}`]: await blocked.client.readResource({ uri: report.sections[0].imageUrl }).then(() => 'SERVED (unexpected)', (error) => `refused ${error.code}`),
};
await blocked.client.close();
fs.rmSync(scratch, { recursive: true, force: true });

report.after = storeFingerprint();
report.storeUnchanged = JSON.stringify(report.before) === JSON.stringify(report.after);
report.ms = Date.now() - started;
console.log(JSON.stringify(report, null, 1));
