// Data service: capture folder -> Postgres -> blur -> published store, at its CLI boundary.
// Uses its own test database (tests/support/test-store.mjs) and temporary folders; never the dev database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { freshTestStore } from './support/test-store.mjs';
import { REPO } from './support/repo.mjs';
import { loadDomainList, pageTitleOf, planTiles, usableShots } from '../src/capture-ingest.mjs';
import { buildLibrary, publishLibrary, PUBLISHED_BY } from '../src/library-publish.mjs';
import { loadSiteEditions } from '../src/site-editions.mjs';

const CAPTURE = path.join(REPO, 'tests/fixtures/capture/2026-11-08');
const PUBLISHER_DIR = process.env.PUBLISHER_DIR || REPO;
const PUBLISHER_PYTHON = process.env.PUBLISHER_PYTHON;
const canBlur = Boolean(PUBLISHER_PYTHON) && fs.existsSync(path.join(PUBLISHER_DIR, 'publisher'));

let store;
let scratch;
let env;

// A copy of the publisher whose face detection and OpenCV modules fail the moment anything imports them.
function publisherWithoutFaceDetection(into) {
  const poisoned = ['face_blur.py', 'blurred_version.py'];
  const source = path.join(PUBLISHER_DIR, 'publisher');
  fs.mkdirSync(path.join(into, 'publisher'), { recursive: true });
  for (const file of fs.readdirSync(source).filter((name) => name.endsWith('.py'))) {
    const contents = poisoned.includes(file) ? 'raise RuntimeError("face detection must not be loaded")\n' : fs.readFileSync(path.join(source, file));
    fs.writeFileSync(path.join(into, 'publisher', file), contents);
  }
  return into;
}

const run = (args) => promisify(execFile)('node', ['scripts/data-service.mjs', ...args], { cwd: REPO, env, timeout: 300_000 })
  .then(({ stdout }) => ({ code: 0, report: JSON.parse(stdout) }))
  .catch((error) => ({ code: error.code, report: error.stdout ? JSON.parse(error.stdout) : null, stderr: error.stderr }));
const readLibrary = () => JSON.parse(fs.readFileSync(path.join(scratch, 'store/library.json'), 'utf8'));
const ours = (library) => library.screens.filter((screen) => screen.publishedBy === PUBLISHED_BY);
const versionStates = async () => (await store.db.query('SELECT blur_state, count(*)::int AS n FROM screen_version GROUP BY 1')).rows;

const BASE_LIBRARY = {
  sample: true,
  sampleNote: 'existing sample',
  generatedAt: '2026-11-07T00:00:00Z',
  products: [{ id: 'old.test', name: 'Old', domain: 'old.test', category: null }, { id: 'takedown.fixture.test', name: 'T', domain: 'takedown.fixture.test', category: null }],
  flavors: [{ id: 'fund-list', name: 'fund list', nameTh: null }],
  screens: [
    { id: 'old.test__home__desktop__t0', productId: 'old.test', flavor: 'fund-list', viewport: 'desktop', pageUrl: 'https://old.test/', pageTitle: null, tileIndex: 0,
      versions: [{ id: 'v', capturedAt: '2026-11-06T00:00:00Z', blurState: 'done', imageKeyFull: 'images/full/a.jpg', imageKeyPublic: 'images/public/a.jpg', width: 1, height: 1 }] },
    { id: 'takedown.fixture.test__home__desktop__t0', productId: 'takedown.fixture.test', flavor: 'fund-list', viewport: 'desktop', pageUrl: 'https://takedown.fixture.test/', pageTitle: null, tileIndex: 0,
      versions: [{ id: 'w', capturedAt: '2026-11-06T00:00:00Z', blurState: 'done', imageKeyFull: 'images/full/b.jpg', imageKeyPublic: 'images/public/b.jpg', width: 1, height: 1 }] },
  ],
};

before(async () => {
  store = await freshTestStore();
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-data-service-'));
  fs.writeFileSync(path.join(scratch, 'blocklist.txt'), 'takedown.fixture.test\n');
  fs.writeFileSync(path.join(scratch, 'quarantine.txt'), 'quarantined.fixture.test\n');
  fs.mkdirSync(path.join(scratch, 'store'));
  fs.mkdirSync(path.join(scratch, 'known-shots'));
  fs.writeFileSync(path.join(scratch, 'store/library.json'), JSON.stringify(BASE_LIBRARY));
  env = {
    ...process.env,
    DATABASE_URL: store.databaseUrl,
    STORAGE_DIR: store.storageDir,
    PUBLISHED_STORE: path.join(scratch, 'store'),
    BLOCKLIST: path.join(scratch, 'blocklist.txt'),
    QUARANTINE: path.join(scratch, 'quarantine.txt'),
    KNOWN_SHOTS: path.join(scratch, 'known-shots'),
    PUBLISHER_DIR: canBlur ? publisherWithoutFaceDetection(path.join(scratch, 'publisher-without-faces')) : PUBLISHER_DIR,
    ...(PUBLISHER_PYTHON ? { PUBLISHER_PYTHON } : {}),
  };
  // Publish must stay on the scratch folder. A developer shell that has B2 set would otherwise list the real bucket.
  for (const name of ['B2_BUCKET', 'B2_ENDPOINT', 'B2_REGION', 'B2_KEY_ID', 'B2_APPLICATION_KEY', 'B2_PREFIX', 'DATA_SERVICE_ENV_FILE']) delete env[name];
});

after(async () => {
  await store?.close();
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
});

test('tiles follow the published sample rule: 2,576 px, tail under 400 dropped, 4 desktop / 6 mobile', () => {
  assert.deepEqual(planTiles(3000, 'desktop').map((t) => t.height), [2576, 424]);
  assert.deepEqual(planTiles(2700, 'mobile').map((t) => t.height), [2576]);
  assert.equal(planTiles(2576 * 9, 'desktop').length, 4);
  assert.equal(planTiles(2576 * 9, 'mobile').length, 6);
});

test('only usable shots are picked; failures, blocklist and quarantine are skipped', () => {
  const { shots, skipped } = usableShots(CAPTURE, { blocklist: new Set(['takedown.fixture.test']), quarantine: new Set(['quarantined.fixture.test']) });
  assert.deepEqual(shots.map((s) => s.file).sort(), [
    'broken.fixture.test__home__desktop.jpg',
    'good.fixture.test__fund__desktop.jpg',
    'good.fixture.test__home__desktop.jpg',
    'good.fixture.test__home__mobile.jpg',
  ]);
  const reasonOf = Object.fromEntries(skipped.map((s) => [s.file, s.reason]));
  assert.equal(reasonOf['good.fixture.test__account__mobile.jpg'], 'page blocked');
  assert.equal(reasonOf['blocked.fixture.test__home__mobile.jpg'], 'site failed');
  assert.equal(reasonOf['takedown.fixture.test__home__desktop.jpg'], 'blocklisted');
  assert.equal(reasonOf['quarantined.fixture.test__home__desktop.jpg'], 'quarantined');
});

test('ingest records whole shots only, and a second ingest adds nothing', async () => {
  const first = await run(['ingest', CAPTURE]);
  assert.equal(first.code, 1, 'the broken shot is reported');
  const [report] = first.report.ingest;
  assert.equal(report.newVersions, 4);
  assert.deepEqual(report.errors.map((e) => e.file), ['broken.fixture.test__home__desktop.jpg']);
  const { rows: broken } = await store.db.query(`SELECT 1 FROM product WHERE domain = 'broken.fixture.test'`);
  assert.equal(broken.length, 0, 'a shot that cannot be read leaves no rows');

  const second = await run(['ingest', CAPTURE]);
  assert.equal(second.report.ingest[0].newVersions, 0);
  assert.equal(second.report.ingest[0].alreadyIngested, 4);
  assert.deepEqual(await versionStates(), [{ blur_state: 'pending', n: 4 }]);

  const { rows: [facts] } = await store.db.query(`SELECT capture FROM screen_version WHERE capture->>'file' = 'good.fixture.test__home__mobile.jpg'`);
  assert.equal(facts.capture.url, 'https://good.fixture.test/');
  assert.equal(facts.capture.title, 'หน้าแรก Good');
  assert.deepEqual(facts.capture.device, { cssWidth: 390, deviceScaleFactor: 2, imageWidth: 780, imageHeight: 2700 });
});

<<<<<<< HEAD
// Intent: "pages and sites each day carry enough for the naming rules": the menu words that led to a page and the names a
// home page gives its site go from the capture folder, through the database, into library.json.
test('menu words and a site\'s own names are kept in the database and listed in library.json, empty where a capture has none', async () => {
  const { rows } = await store.db.query(
    `SELECT p.domain, p.name AS product_name, p.category, pg.url, s.viewport, s.tile_index, v.id AS version_id, v.captured_at, v.thai_ratio, v.tile_text,
            v.capture, v.faces_blurred, v.width, v.height, 'images/full/' || v.id || '.jpg' AS image_key_blurred, 'images/public/' || v.id || '.jpg' AS image_key_public
       FROM screen_version v JOIN screen s ON s.id = v.screen_id JOIN page pg ON pg.id = s.page_id JOIN product p ON p.id = pg.product_id
      ORDER BY v.id`,
  );
  const library = buildLibrary(null, rows);
  const pageMenus = Object.fromEntries(library.screens.map((screen) => [screen.pageUrl, screen.pageMenu]));
  assert.deepEqual(pageMenus, { 'https://good.fixture.test/funds': 'กองทุนรวม', 'https://good.fixture.test/': null });
  assert.deepEqual(library.products[0].siteNames, { ogSiteName: 'Good Fund', applicationName: null, jsonLdName: 'Good Fund Management Co., Ltd.', jsonLdAlternateName: ['Good'] });

  const noWords = buildLibrary(null, rows.map((row) => ({ ...row, capture: { ...row.capture, menu: undefined, siteNames: undefined } })));
  assert.equal(noWords.products[0].siteNames, null);
  assert.ok(noWords.screens.every((screen) => screen.pageMenu === null));
=======
// Intent: THUL-12 part deepen-sites, "ไหนจะภาพหน้า empty อีก": what a backfill of a site already in the library hands on is
// its new pages and its designed 404, labelled as such, and never a blank or error page.
test('a backfill folder of a site the library already has yields its new pages and its designed 404, not a blank or error page', () => {
  const folder = fs.mkdtempSync(path.join(scratch, 'backfill-'));
  fs.mkdirSync(path.join(folder, 'shots'));
  const page = (kind, extra = {}) => ['desktop', 'mobile'].map((viewport) => ({ site: 'old.test', url: `https://old.test/${kind}`, finalUrl: `https://old.test/${kind}`, viewport, pageKind: kind, status: 200, textLen: 900, title: kind, shot: 'ok', ...extra }));
  const records = [
    ...page('page-news'),
    ...page('not-found', { emptyPage: 'not-found', status: 404, linkCount: 6, title: '' }),
    ...page('page-blank', { shot: 'blank' }),
    ...page('page-error', { shot: 'load-error', loadError: 'Application error' }),
  ];
  for (const record of records) fs.writeFileSync(path.join(folder, 'shots', `${record.site}__${record.pageKind}__${record.viewport}.jpg`), 'x');
  fs.writeFileSync(path.join(folder, 'results.json'), JSON.stringify({ sites: [{ site: 'old.test', mode: 'backfill' }], results: records }));

  const { shots, skipped } = usableShots(folder);
  assert.deepEqual(shots.map((shot) => shot.file).sort(), ['old.test__not-found__desktop.jpg', 'old.test__not-found__mobile.jpg', 'old.test__page-news__desktop.jpg', 'old.test__page-news__mobile.jpg']);
  assert.deepEqual([...new Set(skipped.map((shot) => shot.reason))].sort(), ['no shot', 'page blocked']);
  assert.equal(pageTitleOf(shots.find((shot) => shot.record.pageKind === 'not-found').record), '404 Not Found');
  assert.equal(pageTitleOf(shots.find((shot) => shot.record.pageKind === 'page-news').record), 'page-news');
>>>>>>> d68aa4b (fix(capture): keep the free 10 pages cumulative, one daily deadline, and deepening off until the owner turns it on)
});

test('pending Versions are not published, and the existing entries stay as they were', async () => {
  const { code } = await run(['publish']);
  assert.equal(code, 0);
  const library = readLibrary();
  assert.equal(ours(library).length, 0);
  assert.deepEqual(library.screens, [BASE_LIBRARY.screens[0]], 'old entry kept as is; the blocklisted one removed');
  assert.equal(library.sample, true);
});

test('images are written and listed without face detection running; failed Versions are never listed', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) and PUBLISHER_DIR to run the real image step' }, async () => {
  await store.db.query(`UPDATE screen_version SET blur_state = 'failed', blur_error = 'test' WHERE capture->>'file' = 'good.fixture.test__fund__desktop.jpg'`);
  const blur = await run(['blur']);
  assert.equal(blur.code, 0, blur.stderr);
  assert.equal(blur.report.blur.done, 3);

  const { code } = await run(['publish']);
  assert.equal(code, 0);
  const library = readLibrary();
  const screens = ours(library);
  assert.deepEqual(screens.map((s) => `${s.viewport} t${s.tileIndex}`).sort(), ['desktop t0', 'desktop t1', 'mobile t0']);
  for (const screen of screens) {
    const [version] = screen.versions;
    assert.equal(version.blurState, 'done');
    assert.ok(fs.existsSync(path.join(scratch, 'store', version.imageKeyPublic)));
    assert.ok(fs.existsSync(path.join(scratch, 'store', version.imageKeyFull)));
    // Intent (THUL-15): new images are WebP at the pixel size they had as JPEG (the public one at most 720 px wide).
    assert.match(version.imageKeyFull, /^images\/full\/[0-9a-f]{64}\.webp$/);
    assert.match(version.imageKeyPublic, /^images\/public\/[0-9a-f]{64}\.webp$/);
    const full = await sharp(path.join(scratch, 'store', version.imageKeyFull)).metadata();
    const small = await sharp(path.join(scratch, 'store', version.imageKeyPublic)).metadata();
    assert.deepEqual([full.format, full.width, full.height], ['webp', version.width, version.height]);
    assert.deepEqual([small.format, small.width], ['webp', Math.min(version.width, 720)]);
  }
  assert.equal(fs.readFileSync(path.join(scratch, 'store/library.json'), 'utf8').trimEnd().split('\n').length, 1, 'library.json is published minified');
  assert.ok(library.flavors.some((f) => f.id === 'untagged'));
  assert.equal(library.screens[0].id, 'old.test__home__desktop__t0');

  const again = await run(['publish']);
  assert.equal(again.report.publish.versionsFromDataService, 3, 'publishing twice lists each Version once');
  const { rows: checks } = await store.db.query('SELECT image_key, blank FROM section_check ORDER BY image_key');
  assert.deepEqual(checks, screens.map((s) => ({ image_key: s.versions[0].imageKeyPublic, blank: false })).sort((a, b) => a.image_key.localeCompare(b.image_key)),
    'blur judged every image it wrote');

  await store.db.query('UPDATE section_check SET blank = true WHERE image_key = $1', [screens[0].versions[0].imageKeyPublic]);
  fs.writeFileSync(path.join(scratch, 'store/library.json'), `${JSON.stringify(BASE_LIBRARY)}\n`); // as before any of them was listed
  const hidden = await run(['publish']);
  assert.equal(hidden.report.publish.blankLeftOut, 1);
  assert.equal(ours(readLibrary()).length, 2);
  assert.ok(fs.existsSync(path.join(scratch, 'store', screens[0].versions[0].imageKeyPublic)), 'the image file stays');

  // the check before a change of writer (ADR 0011) asks whether the database can still rebuild every entry
  await publishLibrary({ db: store.db, storeDir: path.join(scratch, 'store'), blocklist: new Set(), hide: false });
  assert.equal(ours(readLibrary()).length, 3);

  await store.db.query('UPDATE section_check SET blank = false');
  await run(['publish']);
  assert.equal(ours(readLibrary()).length, 3, 'setting it back lists it again');
});

test('buildLibrary skips Versions whose files are not in the store yet', () => {
  const row = { domain: 'x.test', product_name: 'x.test', category: null, url: 'https://x.test/', viewport: 'desktop', tile_index: 0, version_id: 1,
    captured_at: new Date('2026-11-08T00:00:00Z'), capture: { pageKind: 'home', folder: 'f', file: 'x' }, image_key_blurred: 'images/full/x.jpg', image_key_public: 'images/public/x.jpg', faces_blurred: 0, width: 1, height: 1 };
  assert.equal(buildLibrary(null, [row], { storeHas: () => false }).screens.length, 0);
  assert.equal(buildLibrary(null, [row], { storeHas: () => true }).screens.length, 1);
  assert.equal(buildLibrary(null, [row], { blocklist: new Set(['x.test']) }).screens.length, 0);
});

// Intent: blank Sections already in the library are hidden, without tripping the 2% shrink guard on the published store.
test('a blank Section is left out, an older Version that drew something shows instead, and one publish hides at most 1.5%', () => {
  const version = (id, key) => ({ id, capturedAt: '2026-11-06T00:00:00Z', blurState: 'done', imageKeyFull: `images/full/${key}.jpg`, imageKeyPublic: `images/public/${key}.jpg`, width: 1, height: 1 });
  const screen = (id, versions) => ({ ...BASE_LIBRARY.screens[0], id, versions });
  const blankKeys = new Set(['images/public/blank.jpg']);

  const twoVersions = { ...BASE_LIBRARY, screens: [screen('s', [version('new', 'blank'), version('old', 'drawn')]), ...Array.from({ length: 98 }, (_, i) => screen(`d${i}`, [version(`d${i}`, `d${i}`)]))] };
  const older = buildLibrary(twoVersions, [], { blankKeys });
  assert.deepEqual(older.screens[0].versions.map((v) => v.id), ['old']);
  assert.equal(older.screens.length, 99);

  const manyBlank = { ...BASE_LIBRARY, screens: Array.from({ length: 200 }, (_, i) => screen(`s${i}`, [version(`v${i}`, i < 10 ? 'blank' : `d${i}`)])) };
  const first = buildLibrary(manyBlank, [], { blankKeys });
  assert.deepEqual([first.screens.length, first.blankLeftOut, first.blankStillListed], [197, 3, 7]);
  const second = buildLibrary(first, [], { blankKeys });
  assert.deepEqual([second.screens.length, second.blankStillListed], [195, 5]);
});

test('shots already published or already ingested from another capture are skipped before any write', async () => {
  const copy = path.join(scratch, 'capture-copy');
  fs.cpSync(CAPTURE, copy, { recursive: true });
  fs.copyFileSync(path.join(CAPTURE, 'shots/good.fixture.test__home__mobile.jpg'), path.join(scratch, 'known-shots/sample-source.jpg'));
  const before = (await store.db.query('SELECT count(*)::int AS n FROM screen_version')).rows[0].n;

  const { report } = await run(['ingest', copy, '--name', 'acceptance-copy']);
  const [ingest] = report.ingest;
  assert.equal(ingest.capture, 'acceptance-copy');
  assert.equal(ingest.newVersions, 0);
  const reasonOf = Object.fromEntries(ingest.skipped.map((s) => [s.file, s.reason]));
  assert.equal(reasonOf['good.fixture.test__home__mobile.jpg'], 'same bytes as an already published shot');
  assert.equal(reasonOf['good.fixture.test__home__desktop.jpg'], 'same bytes already ingested from 2026-11-08');
  assert.equal((await store.db.query('SELECT count(*)::int AS n FROM screen_version')).rows[0].n, before);
});

test('a Version whose image the existing library already shows is not listed twice', () => {
  const row = { domain: 'old.test', product_name: 'old.test', category: null, url: 'https://old.test/', viewport: 'desktop', tile_index: 1, version_id: 2,
    captured_at: new Date('2026-11-08T00:00:00Z'), capture: { pageKind: 'home', folder: 'f', file: 'x' }, image_key_blurred: 'images/full/a.jpg', image_key_public: 'images/public/a.jpg', faces_blurred: 0, width: 1, height: 1 };
  const library = buildLibrary(BASE_LIBRARY, [row, { ...row, version_id: 3, tile_index: 2, image_key_blurred: 'images/full/new.jpg', image_key_public: 'images/public/new.jpg' }]);
  assert.equal(library.sameImageAsExisting, 1);
  assert.deepEqual(library.screens.filter((s) => s.publishedBy).map((s) => s.tileIndex), [2]);
});

// Intent: THUL-34's answer, with the repository's own lists. Pages of the sites listed there leave the library (at once, or once
// the Thai ones are in), without the publish losing more than the published store's 2% guard allows.
test('the listed sites lose the pages taken elsewhere, within the same share of the library as blank Sections', () => {
  const editions = loadSiteEditions(path.join(REPO, 'data/site-editions.tsv'));
  const blocklist = loadDomainList([path.join(REPO, 'data/blocklist.txt')]);
  const version = (id) => ({ id, capturedAt: '2026-12-03T00:00:00Z', blurState: 'done', imageKeyFull: `images/full/${id}.jpg`, imageKeyPublic: `images/public/${id}.jpg`, width: 1, height: 1 });
  const screens = (domain, count) => Array.from({ length: count }, (_, i) => (
    { ...BASE_LIBRARY.screens[0], id: `${domain}-${i}`, productId: domain, pageUrl: `https://${domain}/`, versions: [version(`${domain}-${i}`)] }));
  const gone = ['mytoy.tv', 'toysegg.com', 'trip.com'];
  const domains = ['my-best.com', 'uptodown.com', 'tradingview.com', 'pathofexile.com', 'piliapp.com', 'skyscanner.co.th', 'sec.or.th', 'hungryhub.com', ...gone];
  const live = {
    ...BASE_LIBRARY,
    products: domains.map((domain) => ({ id: domain, name: domain, domain, category: 'Travel' })),
    screens: [...domains.flatMap((domain) => screens(domain, 1)), ...screens('other.co.th', 1000)],
  };
  const listedOf = (library) => [...new Set(library.screens.map((screen) => screen.productId))].filter((domain) => domain !== 'other.co.th').sort();

  const hidden = buildLibrary(live, [], { editions, blocklist });
  assert.deepEqual(listedOf(hidden), ['hungryhub.com']);
  assert.deepEqual(hidden.products.map((p) => p.domain), domains.filter((domain) => !gone.includes(domain)), 'a hidden site keeps its name and category');

  const row = (domain, address) => ({ domain, product_name: domain, category: null, url: address, viewport: 'desktop', tile_index: 0, version_id: 9,
    captured_at: new Date('2026-12-21T00:00:00Z'), capture: { pageKind: 'home', folder: 'f', file: 'x', edition: address },
    image_key_blurred: `images/full/new-${domain}.jpg`, image_key_public: `images/public/new-${domain}.jpg`, faces_blurred: 0, width: 1, height: 1 });
  const rows = [row('my-best.com', 'https://th.my-best.com/'), row('hungryhub.com', 'https://web.hungryhub.com/th/bangkok')];
  const replaced = buildLibrary(live, rows, { editions, blocklist });
  assert.deepEqual(replaced.screens.filter((s) => s.productId !== 'other.co.th').map((s) => s.pageUrl).sort(),
    ['https://th.my-best.com/', 'https://web.hungryhub.com/th/bangkok']);

  // 1.5% of 209 listed Versions is 3
  const small = { ...live, screens: [...screens('my-best.com', 5), ...screens('hungryhub.com', 4), ...screens('other.co.th', 200)] };
  const left = (library, domain) => library.screens.filter((s) => s.productId === domain && !s.publishedBy).length;
  const first = buildLibrary(small, rows, { editions });
  assert.deepEqual([left(first, 'my-best.com'), left(first, 'hungryhub.com'), first.wrongEditionLeftOut, first.wrongEditionStillListed], [2, 4, 3, 6]);
  const second = buildLibrary(first, rows, { editions });
  assert.deepEqual([left(second, 'my-best.com'), left(second, 'hungryhub.com')], [0, 3]);
});

test('a site captured from its listed address replaces its old pages, through ingest and publish', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) and PUBLISHER_DIR to run the real image step' }, async () => {
  const address = 'https://th.good.fixture.test/';
  fs.writeFileSync(path.join(scratch, 'editions.tsv'), `good.fixture.test\thide\t${address}\n`);
  env.SITE_EDITIONS = path.join(scratch, 'editions.tsv');
  const goodUrls = () => ours(readLibrary()).filter((s) => s.productId === 'good.fixture.test').map((s) => `${s.viewport} ${s.pageUrl}`).sort();

  fs.writeFileSync(path.join(scratch, 'store/library.json'), JSON.stringify(BASE_LIBRARY)); // too small a library to take any out of
  await run(['publish']);
  assert.deepEqual(goodUrls(), []);

  const folder = path.join(scratch, 'capture-thai');
  fs.mkdirSync(path.join(folder, 'shots'), { recursive: true });
  const file = 'good.fixture.test__home__mobile.jpg';
  fs.writeFileSync(path.join(folder, 'shots', file), await sharp(path.join(CAPTURE, 'shots', file)).negate().jpeg().toBuffer());
  const record = JSON.parse(fs.readFileSync(path.join(CAPTURE, 'results.json'), 'utf8')).results.find((r) => r.site === 'good.fixture.test' && r.pageKind === 'home' && r.viewport === 'mobile');
  fs.writeFileSync(path.join(folder, 'results.json'), JSON.stringify({ sites: [], results: [{ ...record, url: address, finalUrl: address, edition: address }] }));
  assert.equal((await run(['ingest', folder])).code, 0);
  assert.equal((await run(['blur'])).code, 0);
  await run(['publish']);
  assert.deepEqual([...new Set(goodUrls())], [`mobile ${address}`]);
  delete env.SITE_EDITIONS;
});

// Intent: THUL-12 part deepen-sites, "ไหนจะภาพหน้า empty อีก": a backfill of a site the library already has adds its new page and its
// designed 404 to the published library, with the old pages still there, and publishes no blank or error page.
test('a backfill folder of a site already published keeps its old pages and publishes the new page and the 404 with its label', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) and PUBLISHER_DIR to run the real image step' }, async () => {
  const folder = fs.mkdtempSync(path.join(scratch, 'backfill-publish-'));
  fs.mkdirSync(path.join(folder, 'shots'));
  const source = path.join(CAPTURE, 'shots/good.fixture.test__home__mobile.jpg');
  const page = (kind, extra = {}) => ['desktop', 'mobile'].map((viewport) => ({ site: 'old.test', url: `https://old.test/${kind}`, finalUrl: `https://old.test/${kind}`, viewport, pageKind: kind, status: 200, textLen: 900, title: kind, shot: 'ok', ...extra }));
  const records = [...page('page-news'), ...page('not-found', { emptyPage: 'not-found', status: 404, linkCount: 6, title: '' }), ...page('page-blank', { shot: 'blank' }), ...page('page-error', { shot: 'load-error', loadError: 'Application error' })];
  for (const record of records) {
    const file = path.join(folder, 'shots', `${record.site}__${record.pageKind}__${record.viewport}.jpg`);
    // each shot differs, or the library would take them for one picture
    fs.writeFileSync(file, await sharp(source).modulate({ hue: records.indexOf(record) * 20 }).jpeg().toBuffer());
  }
  fs.writeFileSync(path.join(folder, 'results.json'), JSON.stringify({ sites: [{ site: 'old.test', mode: 'backfill' }], results: records }));
  fs.writeFileSync(path.join(scratch, 'store/library.json'), JSON.stringify(BASE_LIBRARY));
  const before = BASE_LIBRARY.screens.map((screen) => screen.id);

  assert.equal((await run(['ingest', folder])).code, 0);
  assert.equal((await run(['blur'])).code, 0);
  assert.equal((await run(['publish'])).code, 0);
  const library = readLibrary();
  const ids = new Set(library.screens.map((screen) => screen.id));
  for (const id of before.filter((id) => id.startsWith('old.test'))) assert.ok(ids.has(id), `${id} was lost`);
  const mine = library.screens.filter((screen) => screen.productId === 'old.test' && screen.publishedBy === PUBLISHED_BY);
  const titleOf = (kind) => mine.filter((screen) => screen.pageUrl.endsWith(`/${kind}`)).map((screen) => screen.pageTitle);
  assert.deepEqual([...new Set(titleOf('not-found'))], ['404 Not Found']);
  assert.ok(titleOf('page-news').length > 0, 'the new page was not published');
  assert.deepEqual([titleOf('page-blank'), titleOf('page-error')], [[], []]);
});

