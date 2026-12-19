// `data-service run` deletes local raw shots only after its own upload succeeded. Uses its own test database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { freshTestStore } from './support/test-store.mjs';
import { REPO } from './support/orchestrator.mjs';
import { FREE_TIER_LIMIT_BYTES } from '../src/cloud-gates.mjs';
import { MACHINE_LOCK } from '../src/writer.mjs';

let store;
let scratch;
let env;
const rawFile = () => path.join(store.storageDir, 'raw/abc.jpg');

before(async () => {
  store = await freshTestStore();
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-cleanup-'));
  fs.mkdirSync(path.join(scratch, 'store/images/full'), { recursive: true });
  fs.mkdirSync(path.join(scratch, 'store/images/public'), { recursive: true });
  fs.mkdirSync(path.join(scratch, 'capture/shots'), { recursive: true });
  fs.writeFileSync(path.join(scratch, 'store/library.json'), '{"sample":false,"products":[],"flavors":[],"screens":[]}');
  fs.writeFileSync(path.join(scratch, 'capture/results.json'), '{"sites":[],"results":[]}');
  fs.writeFileSync(path.join(scratch, 'blocklist.txt'), 'gone.test\n');
  fs.writeFileSync(path.join(scratch, 'empty.txt'), '');
  fs.mkdirSync(path.join(store.storageDir, 'raw'), { recursive: true });
  fs.writeFileSync(rawFile(), 'raw shot');
  fs.writeFileSync(path.join(scratch, 'store/images/full/abc.jpg'), 'full');
  fs.writeFileSync(path.join(scratch, 'store/images/public/abc.jpg'), 'public');
  // One finished Version cut from the raw shot, for a blocklisted domain so the icon step makes no network call.
  const { rows: [product] } = await store.db.query(`INSERT INTO product (name, domain, source) VALUES ('gone', 'gone.test', 'capture') RETURNING id`);
  const { rows: [page] } = await store.db.query(`INSERT INTO page (product_id, url) VALUES ($1, 'https://gone.test/') RETURNING id`, [product.id]);
  const { rows: [screen] } = await store.db.query(`INSERT INTO screen (page_id, viewport, tile_index) VALUES ($1, 'desktop', 0) RETURNING id`, [page.id]);
  await store.db.query(
    `INSERT INTO screen_version (screen_id, captured_at, image_key_full, capture_id, capture, blur_state, image_key_blurred, image_key_public)
     VALUES ($1, now(), 'raw/abc.jpg', 'x/abc#t0', '{}', 'done', 'images/full/abc.jpg', 'images/public/abc.jpg')`,
    [screen.id],
  );
  env = {
    ...process.env,
    DATABASE_URL: store.databaseUrl,
    STORAGE_DIR: store.storageDir,
    PUBLISHED_STORE: path.join(scratch, 'store'),
    BLOCKLIST: path.join(scratch, 'blocklist.txt'),
    QUARANTINE: path.join(scratch, 'empty.txt'),
    KNOWN_SHOTS: path.join(scratch, 'known-shots'),
    CAPTURES_DIR: path.join(scratch, 'captures'),
    COLLECTOR_STATE_DIR: path.join(scratch, 'state'),
    DATA_SERVICE_STATE_DIR: path.join(scratch, 'data-service'),
    B2_BUCKET: 'unreachable', B2_ENDPOINT: 'http://127.0.0.1:9', B2_REGION: 'test', B2_KEY_ID: 'test', B2_APPLICATION_KEY: 'test',
  };
  delete env.DATA_SERVICE_ENV_FILE;
  delete env.B2_PREFIX;
});

after(async () => {
  await store?.close();
  fs.rmSync(scratch, { recursive: true, force: true });
});

const run = (extraEnv = {}) => promisify(execFile)('node', ['scripts/data-service.mjs', 'run', path.join(scratch, 'capture')], { cwd: REPO, env: { ...env, ...extraEnv }, timeout: 120_000 })
  .then(({ stdout }) => ({ code: 0, report: JSON.parse(stdout) }))
  .catch((error) => ({ code: error.code, report: error.stdout ? JSON.parse(error.stdout) : null, stderr: error.stderr }));

test('a failed upload leaves every local copy, and the report says why', async () => {
  const result = await run();
  assert.equal(result.code, 1);
  assert.ok(result.report.upload.error);
  assert.equal(result.report.cleanup, undefined);
  assert.ok(fs.existsSync(rawFile()));
});

test('with B2 off there is no upload and no cleanup', async () => {
  const result = await run({ B2_BUCKET: '', B2_ENDPOINT: '', B2_REGION: '', B2_KEY_ID: '', B2_APPLICATION_KEY: '' });
  assert.equal(result.code, 0);
  assert.ok(result.report.upload.skipped);
  assert.equal(result.report.cleanup, undefined);
  assert.ok(fs.existsSync(rawFile()));
});

// Stands in for the bucket: every listing is empty, and writer.json answers with the next of `writers`.
async function bucketOf(t, writers, { held = 0, allowance = null } = {}) {
  const puts = [];
  const gets = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://bucket');
    req.resume();
    req.on('end', () => {
      if (req.method === 'PUT') puts.push(url.pathname);
      if (req.method === 'GET') gets.push(url.pathname);
      res.setHeader('Content-Type', 'application/xml');
      if (url.searchParams.has('list-type')) return res.end('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>');
      if (url.searchParams.has('versions')) {
        const size = url.searchParams.get('prefix') === 'trial/' ? 0 : held;
        return res.end(`<ListVersionsResult><Version><Key>k</Key><Size>${size}</Size></Version><IsTruncated>false</IsTruncated></ListVersionsResult>`);
      }
      if (allowance && url.pathname.endsWith('/trial/state/allowance.json')) return res.end(allowance);
      if (url.pathname.endsWith('/writer.json')) return res.end(JSON.stringify({ writer: writers.length > 1 ? writers.shift() : writers[0] }));
      if (req.method === 'PUT') return res.end();
      res.statusCode = 404;
      res.end('<Error><Code>NoSuchKey</Code></Error>');
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { puts, gets, env: { B2_BUCKET: 'b', B2_ENDPOINT: `http://127.0.0.1:${server.address().port}` } };
}

// The approved plan's one-writer rule (ADR 0011): the machine publishes nothing while the workflow is the writer.
test('nothing is done while the workflow is the writer', async (t) => {
  const bucket = await bucketOf(t, ['workflow']);
  const result = await run(bucket.env);
  assert.equal(result.code, 4);
  assert.match(result.stderr, /writer is workflow/);
  assert.deepEqual(bucket.puts, []);
});

test('library.json is not replaced once the workflow takes over during a run', async (t) => {
  const bucket = await bucketOf(t, ['machine', 'workflow']);
  const result = await run(bucket.env);
  assert.match(result.report.upload.error, /writer is workflow/);
  assert.deepEqual(bucket.puts.filter((put) => put.endsWith('library.json')), []);
  assert.ok(fs.existsSync(rawFile()));
});

// The marker read under the lock cannot change while the run uploads: a change of writer needs that lock too.
test('the writer marker is read only while holding the lock', async (t) => {
  const bucket = await bucketOf(t, ['machine']);
  await store.db.query('SELECT pg_advisory_lock(hashtext($1))', [MACHINE_LOCK]);
  t.after(() => store.db.query('SELECT pg_advisory_unlock_all()'));
  const result = await run(bucket.env);
  assert.equal(result.code, 4);
  assert.deepEqual(bucket.gets, []);
});

// The approved 9 GB ceiling covers the live side and a trial together.
test('the machine leaves room for an allowed trial when it uploads', async (t) => {
  const bucket = await bucketOf(t, ['machine'], { held: FREE_TIER_LIMIT_BYTES - 1000, allowance: '{"until":"2999-01-01T00:00:00Z"}' });
  const result = await run(bucket.env);
  assert.match(result.report.upload.error, /refusing to upload/);
  assert.deepEqual(bucket.puts.filter((put) => put.endsWith('library.json')), []);
});
