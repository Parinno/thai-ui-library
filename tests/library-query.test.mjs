import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLibraryQuery, loadPublishedLibrary, LibraryError } from '../src/library-query.mjs';

const fixtureDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'library');
const library = loadPublishedLibrary(fixtureDir);
const query = createLibraryQuery(library, { imageUrlFor: (key) => `/img/${key}` });

const everyScreenId = (results) => results.map((screen) => screen.id);
const SCREEN_FIELDS = ['capturedAt', 'flavor', 'id', 'imageUrl', 'product', 'thaiRatio', 'viewport'];

test('loading a folder without library.json fails with the path in the message', () => {
  assert.throws(() => loadPublishedLibrary(path.join(fixtureDir, 'nowhere')), /nowhere\/library\.json/);
});

test('page-chrome, pending and failed versions never appear in any answer', () => {
  for (const access of ['public', 'member']) {
    const everything = JSON.stringify([
      query.listFlavors({ access }),
      query.listProducts({ access }),
      query.searchScreens({ access, limit: 100 }),
    ]);
    assert.doesNotMatch(everything, /page-chrome|chrome|hidden|PENDING|FAILED/i);
  }
  assert.equal(query.searchScreens({ access: 'member', text: 'CHROME-ONLY-TEXT' }).total, 0);
  assert.equal(query.searchScreens({ access: 'member', text: 'PENDING-ONLY-TEXT' }).total, 0);
  assert.equal(query.searchScreens({ access: 'member', text: 'FAILED-ONLY-TEXT' }).total, 0);
});

test('a screen whose only versions are not servable is unknown', () => {
  for (const id of ['example-bank.test__home__desktop__t0', 'example-shop.test__pay__desktop__t1', 'example-hidden.test__a__desktop__t0']) {
    assert.throws(() => query.getScreen({ access: 'member', id }), (error) => error instanceof LibraryError && error.code === 'unknown_screen');
  }
});

test('a screen shows its latest servable version, skipping a newer pending one', () => {
  const screen = query.getScreen({ access: 'member', id: 'example-bank.test__funds__desktop__t0' });
  assert.equal(screen.capturedAt, '2026-10-01T09:00:00Z');
  assert.deepEqual(screen.versions.map((version) => version.id), ['example-bank.test__funds__desktop__t0@2026-10-01']);
});

test('every screen result carries exactly the seven fields, and get_screen versions do too', () => {
  const { results } = query.searchScreens({ access: 'member' });
  for (const screen of results) assert.deepEqual(Object.keys(screen).sort(), SCREEN_FIELDS);
  const detail = query.getScreen({ access: 'member', id: 'example-bank.test__funds__mobile__t0' });
  assert.equal(detail.versions.length, 2);
  for (const version of detail.versions) assert.deepEqual(Object.keys(version).sort(), SCREEN_FIELDS);
  assert.equal(detail.thaiRatio, 0.55);
  assert.equal(detail.versions[1].thaiRatio, null);
});

test('public access returns public-variant urls and member access returns full-res urls', () => {
  const publicScreen = query.getScreen({ access: 'public', id: 'example-shop.test__pay__desktop__t0' });
  const memberScreen = query.getScreen({ access: 'member', id: 'example-shop.test__pay__desktop__t0' });
  assert.match(publicScreen.imageUrl, /^\/img\/images\/public\/[0-9a-f]{64}\.jpg$/);
  assert.match(memberScreen.imageUrl, /^\/img\/images\/full\/[0-9a-f]{64}\.jpg$/);
  assert.match(publicScreen.versions[0].imageUrl, /images\/public\//);
});

test('public access caps the results but still reports the real total', () => {
  const capped = createLibraryQuery(library, { publicResultCap: 2 });
  const publicAnswer = capped.searchScreens({ access: 'public', limit: 50 });
  assert.equal(publicAnswer.results.length, 2);
  assert.equal(publicAnswer.total, 4);
  assert.equal(capped.searchScreens({ access: 'public', limit: 50, offset: 2 }).results.length, 0);
  assert.equal(capped.searchScreens({ access: 'member', limit: 50 }).results.length, 4);
});

test('paging respects limit and offset', () => {
  const all = everyScreenId(query.searchScreens({ access: 'member' }).results);
  const firstTwo = query.searchScreens({ access: 'member', limit: 2 });
  const nextTwo = query.searchScreens({ access: 'member', limit: 2, offset: 2 });
  assert.equal(firstTwo.total, 4);
  assert.deepEqual(everyScreenId(firstTwo.results), all.slice(0, 2));
  assert.deepEqual(everyScreenId(nextTwo.results), all.slice(2, 4));
});

test('each filter narrows the search', () => {
  const ids = (filters) => everyScreenId(query.searchScreens({ access: 'member', ...filters }).results);
  assert.deepEqual(ids({ flavor: 'fund-list' }).length, 2);
  assert.deepEqual(ids({ product: 'example-shop.test' }), ['example-shop.test__pay__desktop__t0']);
  assert.deepEqual(ids({ category: 'finance-investment' }).length, 2);
  assert.deepEqual(ids({ viewport: 'mobile' }).length, 2);
  assert.deepEqual(ids({ flavor: 'fund-list', viewport: 'desktop' }), ['example-bank.test__funds__desktop__t0']);
});

test('text search matches flavor name, Thai flavor name, tile text and page title', () => {
  const ids = (text) => everyScreenId(query.searchScreens({ access: 'member', text }).results);
  assert.deepEqual(ids('checkout'), ['example-shop.test__pay__desktop__t0']);
  assert.deepEqual(ids('หน้ารายการกองทุน').length, 2);
  assert.deepEqual(ids('OTP'), ['example-gov.test__login__mobile__t0']);
  assert.deepEqual(ids('ตะกร้าสินค้า'), ['example-shop.test__pay__desktop__t0']);
  assert.deepEqual(ids('เข้าสู่ระบบ'), ['example-gov.test__login__mobile__t0']);
  assert.deepEqual(ids('กองทุน nonexistent'), []);
});

test('flavors and products list only what has servable screens, with counts', () => {
  assert.deepEqual(query.listFlavors({ access: 'public' }).map((flavor) => [flavor.id, flavor.screenCount]), [['fund-list', 2], ['checkout', 1], ['otp-step', 1]]);
  assert.deepEqual(query.listProducts({ access: 'public' }).map((product) => [product.id, product.screenCount]), [['example-bank.test', 2], ['example-shop.test', 1], ['example-gov.test', 1]]);
  assert.deepEqual(query.listProducts({ access: 'public', category: 'shopping' }).map((product) => product.id), ['example-shop.test']);
  assert.equal(query.getProduct({ access: 'public', id: 'example-gov.test' }).category, null);
  assert.equal(query.getFlavor({ access: 'public', id: 'checkout' }).nameTh, null);
});

test('unknown ids give a typed error', () => {
  const failsWith = (code) => (error) => error instanceof LibraryError && error.code === code;
  assert.throws(() => query.getScreen({ access: 'public', id: 'nope' }), failsWith('unknown_screen'));
  assert.throws(() => query.getFlavor({ access: 'public', id: 'nope' }), failsWith('unknown_flavor'));
  assert.throws(() => query.getFlavor({ access: 'public', id: 'page-chrome' }), failsWith('unknown_flavor'));
  assert.throws(() => query.getFlavor({ access: 'public', id: 'empty-flavor' }), failsWith('unknown_flavor'));
  assert.throws(() => query.getProduct({ access: 'public', id: 'nope' }), failsWith('unknown_product'));
  assert.throws(() => query.searchScreens({ access: 'public', flavor: 'nope' }), failsWith('unknown_flavor'));
  assert.throws(() => query.searchScreens({ access: 'public', product: 'nope' }), failsWith('unknown_product'));
  assert.throws(() => query.searchScreens({ access: 'public', limit: 0 }), failsWith('invalid_argument'));
  assert.throws(() => query.searchScreens({ access: 'everyone' }), failsWith('invalid_access'));
  assert.throws(() => query.listFlavors({}), failsWith('invalid_access'));
});

test('a blocked version is treated like one that was never published', () => {
  const blocking = createLibraryQuery(library, { isBlocked: ({ version }) => version.id === 'example-shop.test__pay__desktop__t0@2026-11-04' });
  assert.throws(() => blocking.getScreen({ access: 'member', id: 'example-shop.test__pay__desktop__t0' }), LibraryError);
  assert.equal(blocking.searchScreens({ access: 'member' }).total, 3);
});

test('image keys resolve only for servable variants the access level may see', () => {
  const { imageKeyFull: fullKey, imageKeyPublic: publicVariantKey } = library.screens.find((s) => s.id === 'example-shop.test__pay__desktop__t0').versions[0];
  const failsWith = (error) => error instanceof LibraryError && error.code === 'unknown_image';

  assert.equal(query.resolveImage({ access: 'public', key: publicVariantKey }).filePath, path.join(fixtureDir, publicVariantKey));
  assert.equal(query.resolveImage({ access: 'member', key: fullKey }).filePath, path.join(fixtureDir, fullKey));
  assert.throws(() => query.resolveImage({ access: 'public', key: fullKey }), failsWith);
  assert.throws(() => query.resolveImage({ access: 'public', key: 'images/public/made-up.jpg' }), failsWith);
  assert.throws(() => query.resolveImage({ access: 'public', key: '../library.json' }), failsWith);
  assert.throws(() => query.resolveImage({ access: 'public', key: `${publicVariantKey}/../../library.json` }), failsWith);

  const chromeVersion = library.screens.find((s) => s.flavor === 'page-chrome').versions[0];
  assert.throws(() => query.resolveImage({ access: 'member', key: chromeVersion.imageKeyPublic }), failsWith);
});

test('a screen reports the pixel size of its latest servable image', () => {
  assert.deepEqual(query.getScreenSize({ access: 'public', id: 'example-bank.test__funds__mobile__t0' }), { width: 120, height: 260 });
  assert.throws(() => query.getScreenSize({ access: 'public', id: 'example-shop.test__pay__desktop__t1' }), (error) => error.code === 'unknown_screen');
});

test('a screen says which page it was cut from and which section of that page it is', () => {
  assert.deepEqual(query.getScreenSource({ access: 'public', id: 'example-shop.test__pay__desktop__t0' }), {
    pageTitle: 'ชำระเงิน', pagePath: '/pay', section: 1, sectionCount: 2,
  });
  assert.deepEqual(query.getScreenSource({ access: 'public', id: 'example-bank.test__funds__mobile__t0' }), {
    pageTitle: 'กองทุนทั้งหมด Example Bank', pagePath: '/funds', section: 1, sectionCount: 1,
  });
  assert.throws(() => query.getScreenSource({ access: 'public', id: 'example-shop.test__pay__desktop__t1' }), (error) => error.code === 'unknown_screen');
});
