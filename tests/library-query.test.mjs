import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { createLibraryQuery, loadPublishedLibrary, parsePublishedLibrary, monthOf, LibraryError } from '../src/library-query.mjs';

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
      query.searchSections({ access, limit: 100 }),
    ]);
    assert.doesNotMatch(everything, /page-chrome|chrome|hidden|PENDING|FAILED/i);
  }
  assert.equal(query.searchSections({ access: 'member', text: 'CHROME-ONLY-TEXT' }).total, 0);
  assert.equal(query.searchSections({ access: 'member', text: 'PENDING-ONLY-TEXT' }).total, 0);
  assert.equal(query.searchSections({ access: 'member', text: 'FAILED-ONLY-TEXT' }).total, 0);
});

test('a screen whose only versions are not servable is unknown', () => {
  for (const id of ['example-bank.test__home__desktop__t0', 'example-shop.test__pay__desktop__t1', 'example-hidden.test__a__desktop__t0']) {
    assert.throws(() => query.getSection({ access: 'member', id }), (error) => error instanceof LibraryError && error.code === 'unknown_section');
  }
});

test('a screen shows its latest servable version, skipping a newer pending one', () => {
  const screen = query.getSection({ access: 'member', id: 'example-bank.test__funds__desktop__t0' });
  assert.equal(screen.capturedAt, '2026-10-01T09:00:00Z');
  assert.deepEqual(screen.versions.map((version) => version.id), ['example-bank.test__funds__desktop__t0@2026-10-01']);
});

test('every screen result carries exactly the seven fields, and get_screen versions do too', () => {
  const { results } = query.searchSections({ access: 'member' });
  for (const screen of results) assert.deepEqual(Object.keys(screen).sort(), SCREEN_FIELDS);
  const detail = query.getSection({ access: 'member', id: 'example-bank.test__funds__mobile__t0' });
  assert.equal(detail.versions.length, 2);
  for (const version of detail.versions) assert.deepEqual(Object.keys(version).sort(), SCREEN_FIELDS);
  assert.equal(detail.thaiRatio, 0.55);
  assert.equal(detail.versions[1].thaiRatio, null);
});

test('every access level gets the full-resolution url', () => {
  for (const access of ['public', 'member']) {
    const screen = query.getSection({ access, id: 'example-shop.test__pay__desktop__t0' });
    assert.match(screen.imageUrl, /^\/img\/images\/full\/[0-9a-f]{64}\.jpg$/);
    assert.match(screen.versions[0].imageUrl, /images\/full\//);
  }
});

test('nothing is capped: public access returns every match, up to the limit asked for', () => {
  const answer = query.searchSections({ access: 'public', limit: 50 });
  assert.equal(answer.total, 4);
  assert.equal(answer.results.length, 4);
  assert.equal(query.searchSections({ access: 'public', limit: 50, offset: 2 }).results.length, 2);
});

test('paging respects limit and offset', () => {
  const all = everyScreenId(query.searchSections({ access: 'member' }).results);
  const firstTwo = query.searchSections({ access: 'member', limit: 2 });
  const nextTwo = query.searchSections({ access: 'member', limit: 2, offset: 2 });
  assert.equal(firstTwo.total, 4);
  assert.deepEqual(everyScreenId(firstTwo.results), all.slice(0, 2));
  assert.deepEqual(everyScreenId(nextTwo.results), all.slice(2, 4));
});

test('each filter narrows the search', () => {
  const ids = (filters) => everyScreenId(query.searchSections({ access: 'member', ...filters }).results);
  assert.deepEqual(ids({ flavor: 'fund-list' }).length, 2);
  assert.deepEqual(ids({ product: 'example-shop.test' }), ['example-shop.test__pay__desktop__t0']);
  assert.deepEqual(ids({ category: 'finance-investment' }).length, 2);
  assert.deepEqual(ids({ viewport: 'mobile' }).length, 2);
  assert.deepEqual(ids({ flavor: 'fund-list', viewport: 'desktop' }), ['example-bank.test__funds__desktop__t0']);
});

test('text search matches flavor name, Thai flavor name, tile text and page title', () => {
  const ids = (text) => everyScreenId(query.searchSections({ access: 'member', text }).results);
  assert.deepEqual(ids('checkout'), ['example-shop.test__pay__desktop__t0']);
  assert.deepEqual(ids('หน้ารายการกองทุน').length, 2);
  assert.deepEqual(ids('OTP'), ['example-gov.test__login__mobile__t0']);
  assert.deepEqual(ids('ตะกร้าสินค้า'), ['example-shop.test__pay__desktop__t0']);
  assert.deepEqual(ids('เข้าสู่ระบบ'), ['example-gov.test__login__mobile__t0']);
  assert.deepEqual(ids('กองทุน nonexistent'), []);
});

test('flavors and products list only what has servable screens, with counts', () => {
  assert.deepEqual(query.listFlavors({ access: 'public' }).map((flavor) => [flavor.id, flavor.sectionCount]), [['fund-list', 2], ['checkout', 1], ['otp-step', 1]]);
  assert.deepEqual(query.listProducts({ access: 'public' }).map((product) => [product.id, product.sectionCount]), [['example-bank.test', 2], ['example-shop.test', 1], ['example-gov.test', 1]]);
  assert.deepEqual(query.listProducts({ access: 'public', category: 'shopping' }).map((product) => product.id), ['example-shop.test']);
  assert.equal(query.getProduct({ access: 'public', id: 'example-gov.test' }).category, null);
  assert.equal(query.getFlavor({ access: 'public', id: 'checkout' }).nameTh, null);
});

test('unknown ids give a typed error', () => {
  const failsWith = (code) => (error) => error instanceof LibraryError && error.code === code;
  assert.throws(() => query.getSection({ access: 'public', id: 'nope' }), failsWith('unknown_section'));
  assert.throws(() => query.getFlavor({ access: 'public', id: 'nope' }), failsWith('unknown_flavor'));
  assert.throws(() => query.getFlavor({ access: 'public', id: 'page-chrome' }), failsWith('unknown_flavor'));
  assert.throws(() => query.getFlavor({ access: 'public', id: 'empty-flavor' }), failsWith('unknown_flavor'));
  assert.throws(() => query.getProduct({ access: 'public', id: 'nope' }), failsWith('unknown_product'));
  assert.throws(() => query.searchSections({ access: 'public', flavor: 'nope' }), failsWith('unknown_flavor'));
  assert.throws(() => query.searchSections({ access: 'public', product: 'nope' }), failsWith('unknown_product'));
  assert.throws(() => query.searchSections({ access: 'public', limit: 0 }), failsWith('invalid_argument'));
  assert.throws(() => query.searchSections({ access: 'everyone' }), failsWith('invalid_access'));
  assert.throws(() => query.listFlavors({}), failsWith('invalid_access'));
});

test('a blocked version is treated like one that was never published', () => {
  const blocking = createLibraryQuery(library, { isBlocked: ({ version }) => version.id === 'example-shop.test__pay__desktop__t0@2026-11-04' });
  assert.throws(() => blocking.getSection({ access: 'member', id: 'example-shop.test__pay__desktop__t0' }), LibraryError);
  assert.equal(blocking.searchSections({ access: 'member' }).total, 3);
});

test('image keys resolve only for servable variants, to everyone', () => {
  const { imageKeyFull: fullKey, imageKeyPublic: publicVariantKey } = library.screens.find((s) => s.id === 'example-shop.test__pay__desktop__t0').versions[0];
  const failsWith = (error) => error instanceof LibraryError && error.code === 'unknown_image';

  assert.equal(query.resolveImage({ access: 'public', key: publicVariantKey }).filePath, path.join(fixtureDir, publicVariantKey));
  assert.equal(query.resolveImage({ access: 'member', key: fullKey }).filePath, path.join(fixtureDir, fullKey));
  assert.equal(query.resolveImage({ access: 'public', key: fullKey }).filePath, path.join(fixtureDir, fullKey));
  assert.throws(() => query.resolveImage({ access: 'public', key: 'images/public/made-up.jpg' }), failsWith);
  assert.throws(() => query.resolveImage({ access: 'public', key: '../library.json' }), failsWith);
  assert.throws(() => query.resolveImage({ access: 'public', key: `${publicVariantKey}/../../library.json` }), failsWith);

  const chromeVersion = library.screens.find((s) => s.flavor === 'page-chrome').versions[0];
  assert.throws(() => query.resolveImage({ access: 'member', key: chromeVersion.imageKeyPublic }), failsWith);
});

test('a product with an icon gives its url and size, and one without gives null', () => {
  const bank = query.getProduct({ access: 'public', id: 'example-bank.test' });
  assert.match(bank.iconUrl, /^\/img\/images\/icons\/[0-9a-f]{64}\.png$/);
  assert.deepEqual([bank.iconWidth, bank.iconHeight], [1, 1]);
  const shop = query.getProduct({ access: 'public', id: 'example-shop.test' });
  assert.deepEqual([shop.iconUrl, shop.iconWidth, shop.iconHeight], [null, null, null]);
});

test('an icon resolves only for a product that has a servable screen, and never by path', () => {
  const failsWith = (error) => error instanceof LibraryError && error.code === 'unknown_image';
  const bankIcon = library.products.find((p) => p.id === 'example-bank.test').iconKey;
  assert.equal(query.resolveImage({ access: 'public', key: bankIcon }).filePath, path.join(fixtureDir, bankIcon));
  // example-hidden.test has the same icon file but no servable screen; its own key is the same file here, so use a made-up one.
  assert.throws(() => query.resolveImage({ access: 'public', key: 'images/icons/made-up.png' }), failsWith);
  assert.throws(() => query.resolveImage({ access: 'public', key: 'images/icons/../../library.json' }), failsWith);
  const hiddenOnly = createLibraryQuery({ ...library, products: library.products.map((p) => (p.id === 'example-hidden.test' ? { ...p, iconKey: 'images/icons/hidden-only.png' } : p)) });
  assert.throws(() => hiddenOnly.resolveImage({ access: 'public', key: 'images/icons/hidden-only.png' }), failsWith);
});

test('a screen reports the pixel size of its latest servable image', () => {
  assert.deepEqual(query.getSectionSize({ access: 'public', id: 'example-bank.test__funds__mobile__t0' }), { width: 120, height: 260 });
  assert.throws(() => query.getSectionSize({ access: 'public', id: 'example-shop.test__pay__desktop__t1' }), (error) => error.code === 'unknown_section');
});

test('a screen says which page it was cut from and which section of that page it is', () => {
  assert.deepEqual(query.getSectionSource({ access: 'public', id: 'example-shop.test__pay__desktop__t0' }), {
    kind: 'website', pageId: query.listScreens({ access: 'public', product: 'example-shop.test' })[0].pageId, pageName: 'ชำระเงิน', pageTitle: 'ชำระเงิน', pagePath: '/pay', section: 1, sectionCount: 2,
  });
  assert.deepEqual(query.getSectionSource({ access: 'public', id: 'example-bank.test__funds__mobile__t0' }), {
    kind: 'website', pageId: query.listScreens({ access: 'public', product: 'example-bank.test', viewport: 'mobile' })[0].pageId, pageName: 'Funds', pageTitle: 'กองทุนทั้งหมด Example Bank', pagePath: '/funds', section: 1, sectionCount: 1,
  });
  assert.throws(() => query.getSectionSource({ access: 'public', id: 'example-shop.test__pay__desktop__t1' }), (error) => error.code === 'unknown_section');
});

// Kinds, capture months and Flows. The fixture library has only Website Screens and no Flows, so these
// tests add a Mobile App Screen and two Flows to a copy of it.
const version = (id, capturedAt) => ({ id, capturedAt, thaiRatio: null, blurState: 'done', facesBlurred: 0, imageKeyFull: `images/full/${'a'.repeat(64)}.jpg`, imageKeyPublic: `images/public/${'a'.repeat(64)}.jpg`, width: 390, height: 844 });
const appScreen = (n, flavor, capturedAt) => ({
  id: `example-bank.test__app${n}__mobile__t0`, productId: 'example-bank.test', kind: 'mobile-app', flavor,
  viewport: 'mobile', pageUrl: `https://example-bank.test/app/${n}`, pageTitle: `App ${n}`, tileIndex: 0,
  versions: [version(`example-bank.test__app${n}__mobile__t0@${capturedAt.slice(0, 10)}`, capturedAt)],
});
const withKinds = {
  ...library,
  screens: [...library.screens, appScreen(1, 'otp-step', '2026-09-20T09:00:00Z'), appScreen(2, 'otp-step', '2026-11-02T09:00:00Z'), appScreen(3, 'checkout', '2026-11-02T09:00:00Z')],
  flows: [
    { id: 'bank-onboarding', productId: 'example-bank.test', kind: 'mobile-app', name: 'Onboarding', capturedAt: '2026-11-02T09:00:00Z',
      screenIds: ['example-bank.test__app3__mobile__t0', 'example-bank.test__app1__mobile__t0', 'example-bank.test__app2__mobile__t0'] },
    { id: 'gov-onboarding', productId: 'example-gov.test', kind: 'website', name: 'Onboarding', capturedAt: '2026-11-03T09:00:00Z',
      screenIds: ['example-gov.test__login__mobile__t0'] },
    { id: 'empty-flow', productId: 'example-gov.test', kind: 'website', name: 'Nothing servable', capturedAt: '2026-11-03T09:00:00Z',
      screenIds: ['example-hidden.test__a__desktop__t0'] },
  ],
};
const kindQuery = createLibraryQuery(withKinds);

test('a screen with no kind is a website screen, and products list the kinds they have', () => {
  assert.equal(query.getSectionSource({ access: 'public', id: 'example-bank.test__funds__mobile__t0' }).kind, 'website');
  assert.deepEqual(query.getProduct({ access: 'public', id: 'example-bank.test' }).kinds, ['website']);
  assert.deepEqual(kindQuery.getProduct({ access: 'public', id: 'example-bank.test' }).kinds, ['website', 'mobile-app']);
});

test('products and screens narrow to a kind, with counts for that kind only', () => {
  assert.deepEqual(kindQuery.listProducts({ access: 'public', kind: 'mobile-app' }).map((product) => [product.id, product.sectionCount]), [['example-bank.test', 3]]);
  assert.deepEqual(kindQuery.listProducts({ access: 'public', kind: 'website' }).map((product) => [product.id, product.sectionCount]), [['example-bank.test', 2], ['example-shop.test', 1], ['example-gov.test', 1]]);
  assert.deepEqual(kindQuery.listProducts({ access: 'public', kind: 'web-app' }), []);
  assert.deepEqual(kindQuery.listProducts({ access: 'public', kind: 'mobile-app', category: 'shopping' }), []);
  assert.equal(kindQuery.searchSections({ access: 'public', kind: 'mobile-app' }).total, 3);
  assert.throws(() => kindQuery.getProduct({ access: 'public', id: 'example-shop.test', kind: 'mobile-app' }), (error) => error.code === 'unknown_product');
  assert.throws(() => kindQuery.listProducts({ access: 'public', kind: 'tablet' }), (error) => error.code === 'invalid_argument');
});

test('an unknown kind in the library is refused when it loads', () => {
  const broken = { ...withKinds, screens: [{ ...appScreen(9, 'otp-step', '2026-11-02T09:00:00Z'), kind: 'tablet' }] };
  assert.throws(() => createLibraryQuery(broken), /unknown kind tablet/);
});

test('a product lists its capture months newest first, and a month shows screens as they were then', () => {
  assert.deepEqual(kindQuery.listProductMonths({ access: 'public', id: 'example-bank.test' }), ['2026-11', '2026-10', '2026-09']);
  assert.deepEqual(kindQuery.listProductMonths({ access: 'public', id: 'example-bank.test', kind: 'mobile-app' }), ['2026-11', '2026-09']);
  assert.deepEqual(kindQuery.listProductMonths({ access: 'public', id: 'example-bank.test', kind: 'website' }), ['2026-11', '2026-10']);
  // A month with a Flow is a month of the Product even when no Screen changed in it.
  const lateFlow = { id: 'late', productId: 'example-gov.test', kind: 'website', name: 'Late', capturedAt: '2026-12-05T09:00:00Z', screenIds: ['example-gov.test__login__mobile__t0'] };
  const withLateFlow = createLibraryQuery({ ...withKinds, flows: [lateFlow] });
  assert.deepEqual(withLateFlow.listProductMonths({ access: 'public', id: 'example-gov.test' }), ['2026-12', '2026-11']);
  const october = kindQuery.searchSections({ access: 'member', product: 'example-bank.test', kind: 'website', month: '2026-10' });
  assert.deepEqual(everyScreenId(october.results), ['example-bank.test__funds__desktop__t0']);
  const september = kindQuery.searchSections({ access: 'member', product: 'example-bank.test', kind: 'mobile-app', month: '2026-09' });
  assert.deepEqual(everyScreenId(september.results), ['example-bank.test__app1__mobile__t0']);
  // A Screen with no newer Version in the month is still there; the month never hides it.
  assert.equal(kindQuery.searchSections({ access: 'member', product: 'example-bank.test', kind: 'mobile-app', month: '2026-11' }).total, 3);
});

test('a capture late on the last day of a month in UTC belongs to the next month in Bangkok', () => {
  assert.equal(monthOf('2026-10-31T20:00:00Z'), '2026-11');
  assert.equal(monthOf('2026-10-31T16:59:00Z'), '2026-10');
});

test('flows list by product, kind, month and name; a flow with nothing servable does not exist', () => {
  assert.deepEqual(kindQuery.listFlows({ access: 'public' }).map((flow) => [flow.id, flow.screenCount]), [['bank-onboarding', 3], ['gov-onboarding', 1]]);
  assert.deepEqual(kindQuery.listFlows({ access: 'public', product: 'example-bank.test' }).map((flow) => flow.id), ['bank-onboarding']);
  assert.deepEqual(kindQuery.listFlows({ access: 'public', kind: 'website' }).map((flow) => flow.id), ['gov-onboarding']);
  assert.deepEqual(kindQuery.listFlows({ access: 'public', month: '2026-10' }), []);
  assert.deepEqual(kindQuery.listFlows({ access: 'public', name: 'Onboarding' }).map((flow) => flow.id), ['bank-onboarding', 'gov-onboarding']);
  assert.deepEqual(kindQuery.listFlowNames({ access: 'public' }), [{ name: 'Onboarding', flowCount: 2, productCount: 2, screenCount: 4 }]);
  assert.throws(() => kindQuery.getFlow({ access: 'public', id: 'empty-flow' }), (error) => error.code === 'unknown_flow');
  assert.deepEqual(library.flows, []);
  assert.deepEqual(query.listFlows({ access: 'public' }), []);
});

test('a flow returns its screens in its own order, as they looked in its month', () => {
  const flow = kindQuery.getFlow({ access: 'public', id: 'bank-onboarding' });
  assert.deepEqual(everyScreenId(flow.screens), ['example-bank.test__app3__mobile__t0', 'example-bank.test__app1__mobile__t0', 'example-bank.test__app2__mobile__t0']);
  assert.equal(flow.month, '2026-11');
  assert.equal(flow.screens.length, flow.screenCount);
});

test('a flow never shows a screen that is blocked or still pending', () => {
  const blocking = createLibraryQuery(withKinds, { isBlocked: ({ screen }) => screen.id === 'example-bank.test__app1__mobile__t0' });
  assert.deepEqual(everyScreenId(blocking.getFlow({ access: 'member', id: 'bank-onboarding' }).screens), ['example-bank.test__app3__mobile__t0', 'example-bank.test__app2__mobile__t0']);
});

test('a block or error page is never served: the error-page flavor (and the other slices of that page), or a recorded status of 400 or more', () => {
  const blocked = {
    ...library,
    screens: [
      ...library.screens,
      { ...appScreen(7, 'error-page', '2026-11-02T09:00:00Z'), kind: 'website', id: 'block-by-flavor' },
      { ...appScreen(6, 'otp-step', '2026-11-02T09:00:00Z'), kind: 'website', id: 'lower-slice-of-block', pageUrl: 'https://example-bank.test/app/7' },
      { ...appScreen(8, 'otp-step', '2026-11-02T09:00:00Z'), kind: 'website', id: 'block-by-status', versions: [{ ...version('block-by-status@a', '2026-11-02T09:00:00Z'), httpStatus: 403 }] },
      { ...appScreen(9, 'otp-step', '2026-11-02T09:00:00Z'), kind: 'website', id: 'fine-with-status', versions: [{ ...version('fine-with-status@a', '2026-11-02T09:00:00Z'), httpStatus: 200 }] },
    ],
  };
  const served = createLibraryQuery(blocked);
  const ids = everyScreenId(served.searchSections({ access: 'member', limit: 100 }).results);
  assert.ok(ids.includes('fine-with-status'));
  assert.ok(!ids.includes('block-by-flavor') && !ids.includes('block-by-status') && !ids.includes('lower-slice-of-block'));
  assert.throws(() => served.getSection({ access: 'member', id: 'block-by-status' }), (error) => error.code === 'unknown_section');
});

// Screens: one whole captured page at one size, made of its Sections.
test('a screen is a page at one size, with its sections in order; both sizes list the same pages', () => {
  const screens = query.listScreens({ access: 'public', product: 'example-shop.test' });
  assert.equal(screens.length, 1);
  const [pay] = screens;
  assert.equal(pay.pagePath, '/pay');
  assert.equal(pay.viewport, 'desktop');
  assert.equal(pay.sectionCount, pay.sections.length);
  assert.match(pay.id, /^example-shop\.test__p[0-9a-f]{8}__desktop$/);
  assert.equal(query.getScreen({ access: 'public', id: pay.id }).pagePath, '/pay');
  assert.throws(() => query.getScreen({ access: 'public', id: 'nope' }), (error) => error.code === 'unknown_screen');
  // The bank's funds page was captured at both sizes: one Screen each, the same page id.
  const bank = query.listScreens({ access: 'public', product: 'example-bank.test' });
  assert.deepEqual(bank.map((screen) => screen.viewport).sort(), ['desktop', 'mobile']);
  assert.equal(new Set(bank.map((screen) => screen.pageId)).size, 1);
  assert.equal(query.getProduct({ access: 'public', id: 'example-bank.test' }).pageCount, 1);
});

test('two records for the same section count once, the newest', () => {
  const twice = {
    ...library,
    screens: [...library.screens, {
      ...appScreen(1, 'otp-step', '2026-11-09T09:00:00Z'), kind: 'website', id: 'dup-of-funds', productId: 'example-bank.test', viewport: 'mobile',
      pageUrl: library.screens.find((s) => s.id === 'example-bank.test__funds__mobile__t0').pageUrl, tileIndex: 0,
    }],
  };
  const [mobile] = createLibraryQuery(twice).listScreens({ access: 'public', product: 'example-bank.test', viewport: 'mobile' });
  assert.equal(mobile.sectionCount, 1);
  assert.equal(mobile.sections[0].id, 'dup-of-funds');
});

// Issue #96: a Section's page asks about every Section in its list, 4,228 of them for the largest. Each answer read the
// whole library, and the page took 50 seconds to open on the live site.
test('asking about one section reads no other section once the library has been read', () => {
  const read = new Set();
  const screens = library.screens.map((screen) => new Proxy(screen, {
    get(target, field) {
      read.add(target.id);
      return target[field];
    },
  }));
  const watched = createLibraryQuery({ ...library, screens });
  const oldest = 'example-bank.test__funds__desktop__t0'; // the last one a search through the list would reach
  const asks = ['getSection', 'getSectionSize', 'getSectionSource'];
  // The library is read once for each index, by the first question that needs it, so every question is asked once
  // first: about another site's Section, so that work repeated for each Section or site still shows up below.
  for (const ask of asks) watched[ask]({ access: 'public', id: 'example-gov.test__login__mobile__t0' });
  for (const ask of asks) {
    read.clear();
    watched[ask]({ access: 'public', id: oldest });
    assert.deepEqual([...read].filter((id) => id !== oldest), [], ask);
  }
});

test('a library read from text (no folder) answers the same, and an image key resolves to the key only', () => {
  const remote = createLibraryQuery(parsePublishedLibrary(fs.readFileSync(path.join(fixtureDir, 'library.json'), 'utf8'), { label: 'b2:published/library.json' }));
  assert.deepEqual(remote.listProducts({ access: 'public' }).map((p) => p.id), query.listProducts({ access: 'public' }).map((p) => p.id));
  const key = library.screens.find((s) => s.id === 'example-shop.test__pay__desktop__t0').versions[0].imageKeyFull;
  assert.deepEqual(remote.resolveImage({ access: 'public', key }), { key, filePath: null });
  assert.throws(() => remote.resolveImage({ access: 'public', key: 'images/full/nope.jpg' }), (error) => error.code === 'unknown_image');
  assert.throws(() => parsePublishedLibrary('{not json', { label: 'b2:published/library.json' }), /b2:published\/library\.json/);
});

test('approved page-job types classify untagged Sections at the Section and product threshold', () => {
  const products = library.products.slice(0, 3);
  const base = library.screens.find((screen) => screen.versions.some((version) => version.blurState === 'done' && version.imageKeyFull && version.imageKeyPublic));
  const pages = new Map();
  const screens = [];
  function add(job, counts, viewport = 'desktop') {
    for (const [index, count] of counts.entries()) {
      const product = products[index];
      const url = `https://${product.domain}/${job.toLowerCase().replaceAll(' ', '-')}`;
      pages.set(url, { job, words: '' });
      for (let tileIndex = 0; tileIndex < count; tileIndex += 1) {
        screens.push({ ...base, id: `${job}-${index}-${viewport}-${tileIndex}`, productId: product.id, pageUrl: url, pageTitle: job, flavor: 'untagged', viewport, tileIndex });
      }
    }
  }
  add('Home', [4, 3, 2]);
  add('Home', [1, 0, 0], 'mobile');
  add('Contact us', [4, 3, 3]);
  add('About us', [4, 3, 2]);
  add('Article', [5, 5, 0]);
  const untagged = { id: 'untagged', name: 'untagged', nameTh: null };
  const source = { ...library, products, flavors: [...library.flavors, untagged], screens, flows: [] };
  const before = JSON.stringify(source);
  const names = { sites: new Map(), pages };
  const result = createLibraryQuery(source, { names });
  const access = 'public';
  assert.deepEqual(result.getFlavor({ access, id: 'home-page' }), { id: 'home-page', name: 'Home', nameTh: 'หน้าแรก', sectionCount: 10 });
  assert.deepEqual(result.getFlavor({ access, id: 'contact-us' }), { id: 'contact-us', name: 'Contact us', nameTh: 'ติดต่อเรา', sectionCount: 10 });
  assert.equal(result.searchSections({ access, flavor: 'untagged' }).total, 19);
  const home = result.searchSections({ access, flavor: 'home-page', limit: 100 });
  assert.equal(home.total, 10);
  assert.ok(home.results.every((screen) => screen.flavor === 'home-page'));
  assert.equal(result.getSection({ access, id: home.results[0].id }).versions[0].flavor, 'home-page');
  assert.equal(result.searchSections({ access, text: 'ติดต่อเรา', flavor: 'contact-us' }).total, 10);
  assert.equal(JSON.stringify(source), before);
});
