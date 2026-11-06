// Seam 1: run the orchestrator twice over a fixture Website, editing it in between,
// and assert on which Screen Versions exist afterwards.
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
const TEMPLATE_SITE = path.join(REPO, 'tests/fixtures/sites/changing.fixture.test');
const DOMAINS = ['unchanged.fixture.test', 'edited.fixture.test', 'banner.fixture.test'];
let sitesDir, seedFile, fixtures, store;

before(async () => {
  sitesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-sites-'));
  for (const domain of DOMAINS) fs.cpSync(TEMPLATE_SITE, path.join(sitesDir, domain), { recursive: true });
  seedFile = path.join(sitesDir, 'seed.jsonl');
  fs.writeFileSync(seedFile, DOMAINS.map((domain) => JSON.stringify({ url: `http://${domain}/`, source: 'seed' })).join('\n'));
  fixtures = await startFixtureServer({ sitesDir });
  store = await freshTestStore();
});
after(async () => {
  await store.close();
  await fixtures.close();
  fs.rmSync(sitesDir, { recursive: true, force: true });
});

async function runOrchestrator(domain) {
  await promisify(execFile)('node', ['scripts/run.mjs', '--seed', seedFile, '--only', domain], {
    cwd: REPO,
    env: {
      ...process.env,
      DATABASE_URL: store.databaseUrl,
      STORAGE_DIR: store.storageDir,
      CAPTURE_HOST_RESOLVER_RULES: fixtures.hostResolverRules,
      CAPTURE_DELAY_MS: '0',
      CAPTURE_SETTLE_MS: '0',
    },
    timeout: 120_000,
  });
}

function editSite(domain, from, to) {
  const file = path.join(sitesDir, domain, 'index.html');
  const html = fs.readFileSync(file, 'utf8');
  assert.ok(html.includes(from), `fixture has no ${from}`);
  fs.writeFileSync(file, html.replaceAll(from, to));
}

async function versionsOf(domain) {
  const { rows } = await store.db.query(
    `SELECT v.id, s.viewport, s.tile_index, v.captured_at, v.last_seen_at
       FROM screen_version v
       JOIN screen s ON s.id = v.screen_id
       JOIN page pg ON pg.id = s.page_id
       JOIN product p ON p.id = pg.product_id
      WHERE p.domain = $1
      ORDER BY s.viewport, s.tile_index, v.id`,
    [domain],
  );
  return rows;
}

const versionCountPerScreen = (versions) => {
  const counts = {};
  for (const v of versions) counts[`${v.viewport} ${v.tile_index}`] = (counts[`${v.viewport} ${v.tile_index}`] ?? 0) + 1;
  return counts;
};

test('a second run over an unchanged page adds no Screen Versions and moves last-seen-at', async () => {
  const domain = 'unchanged.fixture.test';
  await runOrchestrator(domain);
  const first = await versionsOf(domain);
  assert.equal(first.length, 6);

  await runOrchestrator(domain);
  const second = await versionsOf(domain);
  assert.deepEqual(second.map((v) => v.id), first.map((v) => v.id));
  for (const [i, version] of second.entries()) {
    assert.deepEqual(version.captured_at, first[i].captured_at);
    assert.ok(version.last_seen_at > first[i].last_seen_at, `${version.viewport} ${version.tile_index} last-seen-at did not move`);
  }
});

test('editing one part of a page adds a Version only for the Screens it falls in', async () => {
  const domain = 'edited.fixture.test';
  await runOrchestrator(domain);
  editSite(domain, 'โปรโมชันเดือนนี้', 'ลดค่าธรรมเนียม 50% ทุกรายการ');
  await runOrchestrator(domain);

  assert.deepEqual(versionCountPerScreen(await versionsOf(domain)), {
    'desktop 0': 1, 'desktop 1': 2, 'desktop 2': 1,
    'mobile 0': 1, 'mobile 1': 2, 'mobile 2': 1,
  });
});

test('a date-only banner change stays under the threshold and adds no Version', async () => {
  const domain = 'banner.fixture.test';
  await runOrchestrator(domain);
  const first = await versionsOf(domain);
  editSite(domain, '6 พ.ย. 2569', '30 พฤศจิกายน 2569');
  await runOrchestrator(domain);

  assert.deepEqual((await versionsOf(domain)).map((v) => v.id), first.map((v) => v.id));
});
