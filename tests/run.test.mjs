// Seam 1: run the orchestrator CLI against fixture Websites, assert on rows and stored images.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { startFixtureServer } from './support/fixture-server.mjs';
import { freshTestStore } from './support/test-store.mjs';
import { createLocalFolderStorage } from '../src/storage.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fixtures, store, storage;

before(async () => {
  fixtures = await startFixtureServer();
  store = await freshTestStore();
  storage = createLocalFolderStorage(store.storageDir);
});
after(async () => {
  await store.db.end();
  await fixtures.close();
});

async function runOrchestrator(...domains) {
  await promisify(execFile)('node', ['scripts/run.mjs', '--seed', 'tests/fixtures/seed.jsonl', '--only', domains.join(',')], {
    cwd: REPO,
    env: {
      ...process.env,
      DATABASE_URL: store.databaseUrl,
      STORAGE_DIR: store.storageDir,
      SITE_CONFIG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-site-config-')),
      CAPTURE_HOST_RESOLVER_RULES: fixtures.hostResolverRules,
      CAPTURE_DELAY_MS: '0',
      CAPTURE_SETTLE_MS: '0',
    },
    timeout: 120_000,
  });
}

async function screensOf(domain) {
  const { rows } = await store.db.query(
    `SELECT s.viewport, s.tile_index, v.image_key_full, v.tile_text, v.thai_ratio, pg.url
       FROM screen_version v
       JOIN screen s ON s.id = v.screen_id
       JOIN page pg ON pg.id = s.page_id
       JOIN product p ON p.id = pg.product_id
      WHERE p.domain = $1
      ORDER BY s.viewport, s.tile_index`,
    [domain],
  );
  return rows;
}

async function storedImageSize(key) {
  const { width, height } = await sharp(await storage.get(key)).metadata();
  return { width, height };
}

test('a short home page becomes one Screen per viewport, its 300 px tail dropped', async () => {
  await runOrchestrator('short.fixture.test');

  const screens = await screensOf('short.fixture.test');
  assert.deepEqual(screens.map((s) => [s.viewport, s.tile_index]), [['desktop', 0], ['mobile', 0]]);
  assert.equal(screens[0].url, 'http://short.fixture.test/');
  assert.deepEqual(await storedImageSize(screens[0].image_key_full), { width: 1440, height: 2576 });
  assert.deepEqual(await storedImageSize(screens[1].image_key_full), { width: 780, height: 5152 });
});

test('a long home page stops at 4 desktop and 6 mobile Screens', async () => {
  await runOrchestrator('long.fixture.test');

  const screens = await screensOf('long.fixture.test');
  const count = (viewport) => screens.filter((s) => s.viewport === viewport).length;
  assert.equal(count('desktop'), 4);
  assert.equal(count('mobile'), 6);
  for (const screen of screens) assert.equal(await storage.exists(screen.image_key_full), true);
  // mobile cap is 15,000 CSS px: 5 full Screens + a 2,120 px tail kept as the 6th
  const lastMobile = screens.findLast((s) => s.viewport === 'mobile');
  assert.deepEqual(await storedImageSize(lastMobile.image_key_full), { width: 780, height: 2120 * 2 });
});

test('each Screen Version carries its tile text and thaiRatio; a text-free tile has null', async () => {
  await runOrchestrator('mixed.fixture.test');

  const screens = await screensOf('mixed.fixture.test');
  assert.deepEqual(screens.map((s) => [s.viewport, s.tile_index]), [['desktop', 0], ['desktop', 1], ['mobile', 0], ['mobile', 1]]);
  for (const viewport of ['desktop', 'mobile']) {
    const [withText, textFree] = screens.filter((s) => s.viewport === viewport);
    assert.equal(withText.tile_text, 'ค่าธรรมเนียม Fee');
    // ค า ธ ร ร ม เ น ย ม = 10 Thai letters (่ and ี are marks), F e e = 3 Latin letters
    assert.equal(withText.thai_ratio, 10 / 13);
    assert.equal(textFree.tile_text, '');
    assert.equal(textFree.thai_ratio, null);
  }
});
