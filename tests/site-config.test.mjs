// Seam 1: per-site YAML config (#16), through the orchestrator CLI against fixture Websites.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixtureServer } from './support/fixture-server.mjs';
import { freshTestStore } from './support/test-store.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE_CONFIGS = path.join(REPO, 'tests/fixtures/site-config');
let fixtures, store, configDir;

before(async () => {
  fixtures = await startFixtureServer();
  store = await freshTestStore();
  configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-site-config-'));
  fs.cpSync(FIXTURE_CONFIGS, configDir, { recursive: true });
});
after(async () => {
  await store.db.end();
  await fixtures.close();
});

const configFile = (domain) => path.join(configDir, `${domain}.yaml`);

// Returns the run report the CLI prints.
async function runOrchestrator(...domains) {
  const { stdout } = await promisify(execFile)('node', ['scripts/run.mjs', '--seed', 'tests/fixtures/seed.jsonl', '--only', domains.join(',')], {
    cwd: REPO,
    env: {
      ...process.env,
      DATABASE_URL: store.databaseUrl,
      STORAGE_DIR: store.storageDir,
      SITE_CONFIG_DIR: configDir,
      CAPTURE_HOST_RESOLVER_RULES: fixtures.hostResolverRules,
      CAPTURE_DELAY_MS: '0',
      CAPTURE_SETTLE_MS: '0',
    },
    timeout: 120_000,
  });
  return JSON.parse(stdout);
}

async function pagesOf(domain) {
  const { rows } = await store.db.query(
    `SELECT pg.url, pg.picked_by FROM page pg JOIN product p ON p.id = pg.product_id WHERE p.domain = $1 ORDER BY pg.id`,
    [domain],
  );
  return rows;
}

async function tileTextOf(domain, viewport = 'desktop') {
  const { rows } = await store.db.query(
    `SELECT v.tile_text FROM screen_version v
       JOIN screen s ON s.id = v.screen_id JOIN page pg ON pg.id = s.page_id JOIN product p ON p.id = pg.product_id
      WHERE p.domain = $1 AND s.viewport = $2 ORDER BY pg.id, s.tile_index`,
    [domain, viewport],
  );
  return rows.map((r) => r.tile_text).join(' | ');
}

test('a run writes an empty stub for a Website without one and leaves an existing file untouched', async () => {
  const kept = fs.readFileSync(configFile('kept.fixture.test'), 'utf8');
  assert.equal(fs.existsSync(configFile('short.fixture.test')), false);

  await runOrchestrator('short.fixture.test', 'kept.fixture.test');

  const stub = fs.readFileSync(configFile('short.fixture.test'), 'utf8');
  assert.match(stub, /^# short\.fixture\.test/);
  assert.equal(fs.readFileSync(configFile('kept.fixture.test'), 'utf8'), kept);

  // A second run sees the stub as an existing file and keeps it, even after the operator edits it.
  fs.writeFileSync(configFile('short.fixture.test'), 'notes: edited after the stub\n');
  await runOrchestrator('short.fixture.test');
  assert.equal(fs.readFileSync(configFile('short.fixture.test'), 'utf8'), 'notes: edited after the stub\n');
});

test('an unknown key fails that Website with a message naming the key and file; the run continues', async () => {
  const report = await runOrchestrator('typo.fixture.test', 'kept.fixture.test');

  const failure = report.failures.find((f) => f.domain === 'typo.fixture.test');
  assert.ok(failure, 'typo.fixture.test is listed as failed');
  assert.match(failure.error, /unknown key "startUlr"/);
  assert.ok(failure.error.includes(configFile('typo.fixture.test')), 'message names the file');
  assert.equal(await tileTextOf('typo.fixture.test'), '');
  assert.match(await tileTextOf('kept.fixture.test'), /มีไฟล์ตั้งค่าแล้ว/);
});

test('skip: the Website is not captured and the report lists it as skipped', async () => {
  const report = await runOrchestrator('skipped.fixture.test');

  assert.deepEqual(report.skipped, [{ domain: 'skipped.fixture.test', reason: 'skip: true in site config' }]);
  assert.deepEqual(report.failures, []);
  assert.deepEqual(await pagesOf('skipped.fixture.test'), []);
});

test('startUrl: capture starts there instead of the seed home', async () => {
  await runOrchestrator('start.fixture.test');

  assert.deepEqual(await pagesOf('start.fixture.test'), [{ url: 'http://start.fixture.test/th/', picked_by: 'config' }]);
  assert.equal(await tileTextOf('start.fixture.test'), 'configured start');
  assert.equal(await tileTextOf('start.fixture.test', 'mobile'), 'configured start');
});

test('extraUrls: those pages replace the picked ones and are stored picked-by config', async () => {
  await runOrchestrator('extras.fixture.test');

  // Home links to /pricing/ and /about/, which the page picker would choose; the config wins.
  assert.deepEqual(await pagesOf('extras.fixture.test'), [
    { url: 'http://extras.fixture.test/', picked_by: 'auto' },
    { url: 'http://extras.fixture.test/funds/', picked_by: 'config' },
    { url: 'http://extras.fixture.test/promo/', picked_by: 'config' },
  ]);
  assert.equal(await tileTextOf('extras.fixture.test'), 'home ราคา เกี่ยวกับเรา | operator funds | operator promo');
});

test('consentSelectors: the listed consent button is clicked and the banner is gone', async () => {
  await runOrchestrator('consent.fixture.test');

  assert.equal(await tileTextOf('consent.fixture.test'), 'เนื้อหาหลัก');
  assert.equal(await tileTextOf('consent.fixture.test', 'mobile'), 'เนื้อหาหลัก');
});

test('hideFixed: the listed fixed element is hidden from the capture', async () => {
  await runOrchestrator('hidefixed.fixture.test');

  assert.equal(await tileTextOf('hidefixed.fixture.test'), 'เนื้อหา');
  assert.equal(await tileTextOf('hidefixed.fixture.test', 'mobile'), 'เนื้อหา');
});

test('scrollContainer: the scroll pass runs inside it, so its lazy content is captured', async () => {
  await runOrchestrator('scroller.fixture.test');

  assert.equal(await tileTextOf('scroller.fixture.test'), 'ส่วนบน โหลดเมื่อเลื่อน');
  assert.equal(await tileTextOf('scroller.fixture.test', 'mobile'), 'ส่วนบน โหลดเมื่อเลื่อน');
});

test('a selector typo fails that Website loudly instead of matching nothing', async () => {
  const report = await runOrchestrator('badselector.fixture.test');

  const errors = report.failures.filter((f) => f.domain === 'badselector.fixture.test').map((f) => f.error);
  assert.deepEqual(errors, [
    'site config hideFixed: invalid CSS selector "#chat["',
    'site config hideFixed: invalid CSS selector "#chat["',
  ]);
});

test('a consent selector whose click fails is reported as degraded, not passed silently', async () => {
  const report = await runOrchestrator('stuckconsent.fixture.test');

  const degraded = report.degraded.filter((d) => d.domain === 'stuckconsent.fixture.test');
  assert.deepEqual(degraded.map((d) => d.viewport), ['desktop', 'mobile']);
  for (const { reason } of degraded) assert.match(reason, /^site config consentSelectors: click on "#pdpa \.pdpa-ok" failed: /);
  assert.deepEqual(report.failures, []);
  const { rows } = await store.db.query(`SELECT progress->'stuckconsent.fixture.test'->>'capture' AS state FROM run WHERE id = $1`, [report.runId]);
  assert.equal(rows[0].state, 'degraded');
});
