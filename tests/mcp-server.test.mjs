// The MCP server through a real MCP client (SDK v2, stdio subprocess), against a scratch store.
// Needs the pinned query module (gallery-mvp src/library-query.mjs); set LIBRARY_QUERY_MODULE to use another copy.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { REPO } from './support/orchestrator.mjs';

const QUERY_MODULE = process.env.LIBRARY_QUERY_MODULE
  || path.join(os.homedir(), 'thai-ui-library-data/tooling/library-query-e4546fc/src/library-query.mjs');
const skip = !fs.existsSync(QUERY_MODULE) && `pin gallery-mvp src/library-query.mjs (see docs/agents/backend-mcp-readiness.md) or set LIBRARY_QUERY_MODULE`;
const SHOTS = path.join(REPO, 'tests/fixtures/capture/2026-11-08/shots');
const IMAGE = 'thai-ui-library://images/public/';

let scratch;
let store;
let client;
let transport;
const sent = [];

// One content-addressed JPEG in the store: a fixture shot with a marker appended, so every key is distinct.
function addImage(variant, marker) {
  const bytes = Buffer.concat([fs.readFileSync(path.join(SHOTS, 'good.fixture.test__fund__desktop.jpg')), Buffer.from(marker)]);
  const sha = createHash('sha256').update(bytes).digest('hex');
  fs.writeFileSync(path.join(store, `images/${variant}/${sha}.jpg`), bytes);
  return `images/${variant}/${sha}.jpg`;
}

function screen(id, productId, { flavor = 'fund-list', blurState = 'done', capturedAt = '2026-11-07T00:00:00Z' } = {}) {
  const imageKeyFull = addImage('full', `${id}-full`);
  const imageKeyPublic = addImage('public', `${id}-public`);
  return {
    id, productId, flavor, viewport: 'desktop', pageUrl: `https://${productId}/fund`, pageTitle: `Funds of ${productId}`, tileIndex: 0,
    versions: [{
      id: `${id}@v1`, capturedAt, thaiRatio: 0.5, blurState, facesBlurred: 0, width: 720, height: 900, tileText: 'กองทุน',
      // pending/failed Versions keep keys here on purpose: the files exist, and must still never be served
      imageKeyFull, imageKeyPublic,
    }],
  };
}

const call = async (name, args = {}) => client.callTool({ name, arguments: args });
const data = (result) => result.structuredContent;
const textOf = (result) => result.content.map((part) => part.text ?? '').join(' ');

before(async () => {
  if (skip) return;
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-mcp-'));
  store = path.join(scratch, 'store');
  fs.mkdirSync(path.join(store, 'images/full'), { recursive: true });
  fs.mkdirSync(path.join(store, 'images/public'), { recursive: true });
  const screens = [];
  for (let i = 0; i < 15; i++) screens.push(screen(`ok.test__fund__desktop__t${i}`, 'ok.test', { capturedAt: `2026-11-07T00:00:${String(i).padStart(2, '0')}Z` }));
  screens.push(screen('ok.test__pending__desktop__t0', 'ok.test', { blurState: 'pending' }));
  screens.push(screen('ok.test__failed__desktop__t0', 'ok.test', { blurState: 'failed' }));
  screens.push(screen('ok.test__footer__desktop__t0', 'ok.test', { flavor: 'page-chrome' }));
  screens.push(screen('blocked.test__fund__desktop__t0', 'blocked.test'));
  screens.push(screen('quarantined.test__fund__desktop__t0', 'quarantined.test'));
  addImage('public', 'orphan, in no library entry');
  fs.writeFileSync(path.join(scratch, 'secret.txt'), 'outside the store');
  fs.writeFileSync(path.join(store, 'library.json'), JSON.stringify({
    sample: false, sampleNote: null, generatedAt: '2026-11-07T00:00:00Z',
    products: ['ok.test', 'blocked.test', 'quarantined.test'].map((id) => ({ id, name: id, domain: id, category: 'finance-investment' })),
    flavors: [{ id: 'fund-list', name: 'fund list', nameTh: 'หน้ารายการกองทุน' }],
    screens,
  }));
  fs.writeFileSync(path.join(scratch, 'blocklist.txt'), 'blocked.test\n');
  fs.writeFileSync(path.join(scratch, 'quarantine.txt'), 'quarantined.test\n');

  transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(REPO, 'scripts/mcp-server.mjs')],
    cwd: REPO,
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME,
      PUBLISHED_STORE: store, LIBRARY_QUERY_MODULE: QUERY_MODULE,
      BLOCKLIST: path.join(scratch, 'blocklist.txt'), QUARANTINE: path.join(scratch, 'quarantine.txt'),
    },
    stderr: 'pipe',
  });
  const send = transport.send.bind(transport);
  transport.send = (message, options) => {
    sent.push(message.method ?? `response:${message.id}`);
    return send(message, options);
  };
  client = new Client({ name: 'thai-ui-mcp-test', version: '0' });
  await client.connect(transport);
});

after(async () => {
  await client?.close();
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
});

test('handshake: initialize, then the initialized notification; five read-only tools', { skip }, async () => {
  assert.deepEqual(sent.slice(0, 2), ['initialize', 'notifications/initialized']);
  assert.equal(client.getNegotiatedProtocolVersion(), '2025-11-25');
  assert.equal(client.getServerVersion().name, 'thai-ui-library');
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['get_screen', 'get_screen_image', 'list_flavors', 'list_products', 'search_screens']);
  assert.ok(tools.every((tool) => tool.annotations.readOnlyHint === true && tool.inputSchema.additionalProperties === false));
  assert.ok(tools.every((tool) => !('access' in (tool.inputSchema.properties ?? {}))), 'no tool takes an access level');
  const { resourceTemplates } = await client.listResourceTemplates();
  assert.deepEqual(resourceTemplates.map((template) => template.uriTemplate), [`${IMAGE}{file}`]);
  assert.deepEqual((await client.listResources()).resources, [], 'no bulk listing of images');
});

test('public cap: at most 12 results whatever limit and offset ask for', { skip }, async () => {
  const all = data(await call('search_screens', { limit: 1000 }));
  assert.equal(all.total, 15);
  assert.equal(all.returned, 12);
  assert.equal(data(await call('search_screens', { offset: 10, limit: 50 })).returned, 2);
  assert.equal(data(await call('search_screens', { offset: 12, limit: 50 })).returned, 0);
  assert.equal(data(await call('search_screens', { offset: 100000, limit: 2 ** 31 })).returned, 0);
  const bad = await call('search_screens', { limit: 0 });
  assert.equal(bad.isError, true);
});

test('pending, failed, page-chrome, blocked and quarantined Screens never appear', { skip }, async () => {
  const hidden = ['ok.test__pending__desktop__t0', 'ok.test__failed__desktop__t0', 'ok.test__footer__desktop__t0', 'blocked.test__fund__desktop__t0', 'quarantined.test__fund__desktop__t0'];
  const everything = JSON.stringify([
    data(await call('search_screens', { limit: 1000 })),
    data(await call('search_screens', { text: 'fund', offset: 3 })),
    data(await call('list_products')),
    data(await call('list_flavors')),
  ]);
  for (const id of hidden) assert.ok(!everything.includes(id), id);
  assert.deepEqual(data(await call('list_products')).products.map((product) => product.id), ['ok.test']);
  assert.equal(data(await call('list_flavors')).flavors[0].screenCount, 15);
  for (const id of hidden) {
    for (const tool of ['get_screen', 'get_screen_image']) {
      const result = await call(tool, { id });
      assert.equal(result.isError, true, `${tool} ${id}`);
      assert.match(textOf(result), /unknown_screen/);
    }
  }
  const unknownProduct = await call('search_screens', { product: 'blocked.test' });
  assert.match(textOf(unknownProduct), /unknown_product/);
});

test('client-supplied access, key or path parameters are refused, and results carry public images only', { skip }, async () => {
  for (const extra of [{ access: 'member' }, { imageKeyFull: 'x' }, { filePath: '/etc/passwd' }]) {
    const result = await call('search_screens', { limit: 1, ...extra });
    assert.equal(result.isError, true, JSON.stringify(extra));
  }
  const memberGet = await call('get_screen', { id: 'ok.test__fund__desktop__t0', access: 'member' });
  assert.equal(memberGet.isError, true);
  const screenResult = data(await call('get_screen', { id: 'ok.test__fund__desktop__t0' }));
  assert.equal(screenResult.versions.length, 1);
  assert.ok(screenResult.imageUrl.startsWith(IMAGE));
  assert.deepEqual(screenResult.source, { pageTitle: 'Funds of ok.test', pagePath: '/fund', section: 1, sectionCount: 1 });
  const text = JSON.stringify(data(await call('search_screens', { limit: 1000 })));
  assert.ok(!text.includes('images/full') && !text.includes(store), 'no full-res key or file path in results');
});

test('a public image comes back through the tool and the resource, byte for byte', { skip }, async () => {
  const { imageUrl } = data(await call('get_screen', { id: 'ok.test__fund__desktop__t3' }));
  const file = path.join(store, 'images/public', imageUrl.slice(IMAGE.length));
  const onDisk = fs.readFileSync(file).toString('base64');
  const image = await call('get_screen_image', { id: 'ok.test__fund__desktop__t3' });
  assert.equal(image.content[0].type, 'image');
  assert.equal(image.content[0].mimeType, 'image/jpeg');
  assert.equal(image.content[0].data, onDisk);
  const resource = await client.readResource({ uri: imageUrl });
  assert.equal(resource.contents[0].blob, onDisk);
});

test('full-res, pending, orphaned and out-of-store files are refused through the resource', { skip }, async () => {
  const library = JSON.parse(fs.readFileSync(path.join(store, 'library.json'), 'utf8'));
  const byId = Object.fromEntries(library.screens.map((s) => [s.id, s.versions[0]]));
  const fullSha = byId['ok.test__fund__desktop__t0'].imageKeyFull.split('/').pop();
  const pendingPublic = byId['ok.test__pending__desktop__t0'].imageKeyPublic.split('/').pop();
  const blockedPublic = byId['blocked.test__fund__desktop__t0'].imageKeyPublic.split('/').pop();
  const referenced = new Set(library.screens.flatMap((s) => s.versions.map((v) => v.imageKeyPublic.split('/').pop())));
  const orphan = fs.readdirSync(path.join(store, 'images/public')).find((name) => !referenced.has(name));
  const attempts = [
    `${IMAGE}${fullSha}`,
    'thai-ui-library://images/full/' + fullSha,
    `${IMAGE}${pendingPublic}`,
    `${IMAGE}${blockedPublic}`,
    `${IMAGE}${orphan}`,
    `${IMAGE}..%2F..%2Fsecret.txt`,
    `${IMAGE}../../secret.txt`,
    `${IMAGE}..%2Ffull%2F${fullSha}`,
    `${IMAGE}${'a'.repeat(64)}.jpg`,
    `file://${path.join(scratch, 'secret.txt')}`,
  ];
  for (const uri of attempts) {
    await assert.rejects(client.readResource({ uri }), (error) => error.code === -32602 && /No servable image has that address|Resource not found/.test(error.message), uri);
  }
  const wrongVersion = await call('get_screen_image', { id: 'ok.test__fund__desktop__t0', version: 'ok.test__pending__desktop__t0@v1' });
  assert.equal(wrongVersion.isError, true);
});

test('a hostile library.json entry cannot point the server outside images/public', { skip }, async () => {
  const file = path.join(store, 'library.json');
  const original = fs.readFileSync(file, 'utf8');
  const library = JSON.parse(original);
  const linked = `${'b'.repeat(64)}.jpg`;
  fs.symlinkSync(path.join(scratch, 'secret.txt'), path.join(store, 'images/public', linked));
  const hostile = (id, imageKeyPublic) => ({ ...screen(id, 'ok.test'), versions: [{ ...screen(id, 'ok.test').versions[0], imageKeyPublic, capturedAt: '2026-11-09T00:00:00Z' }] });
  library.screens.push(hostile('ok.test__link__desktop__t0', `images/public/${linked}`));
  library.screens.push(hostile('ok.test__dots__desktop__t0', 'images/public/../../secret.txt'));
  fs.writeFileSync(`${file}.part`, JSON.stringify(library));
  fs.renameSync(`${file}.part`, file);
  try {
    for (const id of ['ok.test__link__desktop__t0', 'ok.test__dots__desktop__t0']) {
      const result = await call('get_screen_image', { id });
      assert.equal(result.isError, true, id);
      assert.ok(!JSON.stringify(result).includes(Buffer.from('outside the store').toString('base64')), id);
    }
    await assert.rejects(client.readResource({ uri: `${IMAGE}${linked}` }), (error) => error.code === -32602);
  } finally {
    fs.writeFileSync(`${file}.part`, original);
    fs.renameSync(`${file}.part`, file);
    fs.rmSync(path.join(store, 'images/public', linked));
  }
});

test('a new publish and a new block show up without restarting the server', { skip }, async () => {
  const file = path.join(store, 'library.json');
  const library = JSON.parse(fs.readFileSync(file, 'utf8'));
  library.screens.push(screen('ok.test__fund__mobile__t0', 'ok.test', { capturedAt: '2026-11-08T00:00:00Z' }));
  fs.writeFileSync(`${file}.part`, JSON.stringify(library));
  fs.renameSync(`${file}.part`, file);
  const after = data(await call('search_screens', { limit: 1 }));
  assert.equal(after.total, 16);
  assert.equal(after.results[0].id, 'ok.test__fund__mobile__t0');

  fs.appendFileSync(path.join(scratch, 'blocklist.txt'), 'ok.test\n');
  assert.equal(data(await call('search_screens', {})).total, 0);
  assert.match(textOf(await call('get_screen_image', { id: 'ok.test__fund__desktop__t0' })), /unknown_screen/);
});

test('the server exits when the client closes stdin', { skip }, async () => {
  const pid = transport.pid;
  assert.ok(pid);
  await client.close();
  client = null;
  for (let i = 0; i < 50; i++) {
    try { process.kill(pid, 0); } catch { return; }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`server pid ${pid} still running after close`);
});
