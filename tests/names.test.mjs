// Names a person reads instead of what the site wrote. Intent (the owner's words): the sidebar should say what each
// page is for, and a website should go by its short English product name, Thai only when it has no English one.
// Addresses and titles below are real captures from the published library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLibraryQuery, parsePublishedLibrary } from '../src/library-query.mjs';
import { parsePageList, parseSiteList } from '../src/name-lists.mjs';
import { namePages } from '../src/page-names.mjs';
import { siteNameByRule } from '../src/site-name.mjs';

const BKI = 'บริษัท กรุงเทพประกันภัย จำกัด (มหาชน) : ';
const BKI_PAGES = [
  ['/', ''],
  ['/th/career', 'ร่วมงานกับเรา'],
  ['/th/member', 'MY ACCOUNT'],
  ['/th/company', 'บริษัทของเรา'],
  ['/th/product', 'สินค้าประกันภัย'],
  ['/th/contact-us', 'ติดต่อเรา'],
  ['/th/company/news/1211', 'กรุงเทพประกันภัยรับรางวัลเชิดชูเกียรติสถานประกอบกิจการดีเด่น ปีที่ 8'],
  ['/th/product/promotion/170', 'ทุนประกันภัยสูงสุด 50 ล้านบาท'],
  ['/th/product/promotion/181', 'คุ้มครองทุกที่ตลอด 24 ชม.'],
].map(([path, title]) => ({ url: `https://www.bangkokinsurance.com${path}`, title: BKI + title }));
const BKI_SITE = { domain: 'bangkokinsurance.com', name: 'Bangkok Insurance' };

const pageNamesOf = (site, pages, listed) => {
  const names = namePages(site, pages, listed);
  return pages.map((page) => names.get(page.url).pageName);
};

test('pages whose titles all start with the company name are named by what they are for', () => {
  assert.deepEqual(pageNamesOf(BKI_SITE, BKI_PAGES), [
    'Home', 'Careers', 'My account', 'About us', 'Insurance plans', 'Contact us',
    'News article: กรุงเทพประกันภัยรับรางวัลเชิดชูเกียรติสถานประกอบกิจการดีเด่น ปีที่ 8',
    'Promotion: ทุนประกันภัยสูงสุด 50 ล้านบาท',
    'Promotion: คุ้มครองทุกที่ตลอด 24 ชม.',
  ]);
});

test('a rule reads an address the way a person would, where the first prototype misread it', () => {
  const read = (domain, path, menu, title) => {
    const url = `https://www.${domain}/${path}`;
    return namePages({ domain, name: domain }, [{ url, menu, title }]).get(url).job;
  };
  assert.equal(read('chillpainai.com', 'products/AlangkaCruise', 'บัตรล่องเรือดินเนอร์ อลังกา ครูซ', 'บัตรล่องเรือดินเนอร์ อลังกา ครูซ · ไอคอนสยาม กรุงเทพฯ'), 'Product');
  assert.equal(read('advice.co.th', 'product/smartphone', '', 'ราคาโทรศัพท์ เลือกมือถือให้พอดีกับงบคุณ - Advice'), 'Products');
  assert.equal(read('asziimind.com', 'product_detail.php?id=91', '', 'Pro! R9 INCA OIL FACTORY DEAL (2 กระปุก)'), 'Product');
  assert.equal(read('berlnw.com', 'เกี่ยวกับเรา', '', 'ประวัติเบอร์เทพ'), 'About us');
  assert.equal(read('thaipbs.or.th', 'program/watch/promo', '', 'ตัวอย่างรายการ | Thai PBS รายการไทยพีบีเอส'), 'Videos');
  assert.equal(read('fitwhey.com', 'order/tracking', '', 'ผู้นำด้าน เวย์โปรตีน อาหารเสริม ของแท้ จากสหรัฐอเมริกาที่ FITWHEY'), 'Order tracking');
  assert.equal(read('iccs.ac.th', 'services/v3-human_resources/', '', 'กองบริหารทรัพยากรบุคคล – สถาบันวิทยาลัยชุมชน'), 'Department');
  assert.equal(read('wongnai.com', 'restaurants/1263401xP-อาวน์ชา-owl-cha-สาขา-ซีคอน-บางแค', '', 'ร้าน อาวน์ชา ( OWL CHA ) สาขา ซีคอน บางแค | รีวิวร้านอาหาร'), 'Restaurant');
  assert.equal(read('patana.ac.th', 'learning-at-patana/secondary-school/pastoral-support/', '', 'Pastoral Support - Bangkok Patana School'), null);
  assert.equal(read('samsung.com', 'th/tvs/', '', 'ซื้อ Smart TV รุ่นล่าสุด ราคาโปรโมชัน | Samsung Thailand'), null);
  assert.equal(read('tidlor.com', 'th/debt-re-internal', '', 'รับเรื่องมาตราการช่วยเหลือ'), null);
  assert.equal(read('camphub.in.th', 'ad/', 'ติดต่อโฆษณา', 'ติดต่อโฆษณา – CAMPHUB'), 'Advertise with us');
  assert.equal(read('jib.co.th', 'web/branch/', 'ติดต่อเรา', 'ศูนย์รวมสินค้าไอที คอมประกอบ Notebook ผ่อน 0% ราคาดีที่ JIB'), 'Branches and locations');
  assert.equal(read('spu.ac.th', 'bachelor/', 'คณะ/สาขาที่เปิดรับ', 'คณะและสาขาที่เปิดรับ ปริญญาตรี ปีการศึกษา 2570'), 'Courses');
  assert.equal(read('decathlon.co.th', 's/decathlon-membership', 'สิทธิพิเศษสมาชิก สมัครเลย', 'สิทธิสมาชิก | ดีแคทลอน ประเทศไทย'), 'Membership');
});

test('a page in data/names keeps its name when a later publish gives it another title', () => {
  const page = BKI_PAGES[6];
  const listed = parsePageList(`${page.url}\tNews article\tรับรางวัลสถานประกอบกิจการดีเด่น\n`);
  for (const title of [page.title, `${BKI}โปรโมชั่นประจำเดือน`]) {
    assert.deepEqual(pageNamesOf(BKI_SITE, [{ ...page, title }], listed), ['News article: รับรางวัลสถานประกอบกิจการดีเด่น']);
  }
});

test('no two pages of a site share a name, even when both are listed or read the same way', () => {
  const pages = [
    { url: 'https://www.kalyanamitra.org/', title: 'Kalyanamitra' },
    { url: 'https://www.kalyanamitra.org/th/', title: 'Kalyanamitra' },
  ];
  const listed = parsePageList(pages.map((page) => `${page.url}\tHome\t`).join('\n'));
  for (const list of [listed, new Map()]) {
    assert.deepEqual(pageNamesOf({ domain: 'kalyanamitra.org', name: 'Kalyanamitra' }, pages, list), ['Home', 'Home (th)']);
  }
});

test('a site with no listed name takes its own words where they match its domain, else the domain', () => {
  assert.equal(siteNameByRule('ktc.co.th', ['KTC : บริษัท บัตรกรุงไทย จำกัด (มหาชน)']), 'KTC');
  assert.equal(siteNameByRule('ru.ac.th', ['ru.ac.th', 'Ramkhamhaeng University']), 'Ramkhamhaeng University');
  assert.equal(siteNameByRule('bangkokinsurance.com', ['บริษัท กรุงเทพประกันภัย จำกัด (มหาชน) :']), 'bangkokinsurance.com');
});

test('a names file with a job the gallery does not know, or a line listed twice, is refused', () => {
  assert.throws(() => parsePageList('https://a.test/\tCareer\t'), /unknown job "Career"/);
  assert.throws(() => parseSiteList('a.test\tA\na.test\tB'), /listed twice/);
});

// The gallery and the MCP server both read names through the query service.
const library = parsePublishedLibrary(JSON.stringify({
  products: [{ id: 'ktc.co.th', name: 'KTC : บริษัท บัตรกรุงไทย จำกัด (มหาชน)', domain: 'ktc.co.th', category: null }],
  flavors: [{ id: 'fund-list', name: 'fund list', nameTh: null }],
  screens: [{
    id: 'ktc.co.th__careers__desktop__t0', productId: 'ktc.co.th', flavor: 'fund-list', viewport: 'desktop',
    pageUrl: 'https://www.ktc.co.th/careers', pageTitle: 'KTC : บริษัท บัตรกรุงไทย จำกัด (มหาชน)', tileIndex: 0,
    versions: [{ id: 'v', capturedAt: '2026-12-01T00:00:00Z', blurState: 'done', imageKeyFull: 'images/full/a.webp', imageKeyPublic: 'images/public/b.webp', width: 1440, height: 900 }],
  }],
}));

test('the library answers with the listed site name, the page name beside the title, and finds both', () => {
  const query = createLibraryQuery(library);
  assert.equal(query.listProducts({ access: 'public' })[0].name, 'KTC');
  const [screen] = query.listScreens({ access: 'public' });
  assert.equal(screen.pageName, 'Careers');
  assert.equal(screen.pageTitle, 'KTC : บริษัท บัตรกรุงไทย จำกัด (มหาชน)');
  for (const text of ['careers', 'ร่วมงานกับเรา', 'KTC', 'บัตรกรุงไทย', 'ktc.co.th']) {
    assert.equal(query.searchSections({ access: 'public', text }).total, 1, text);
  }
  assert.equal(query.searchSections({ access: 'public', text: 'โปรโมชัน' }).total, 0);
});

// Intent (THUL-33 part 2): the menu words that led to a page, and the names a home page gives its site, reach the naming
// rules through library.json. A library.json from before they were kept still reads, and a names file still wins.
const withWords = (screen, product, extra = {}) => parsePublishedLibrary(JSON.stringify({
  products: [{ id: 'spu.ac.th', name: 'spu.ac.th', domain: 'spu.ac.th', category: null, ...product }],
  flavors: [{ id: 'fund-list', name: 'fund list', nameTh: null }],
  screens: [{
    id: 'spu.ac.th__bachelor__desktop__t0', productId: 'spu.ac.th', flavor: 'fund-list', viewport: 'desktop',
    pageUrl: 'https://www.spu.ac.th/bachelor/?year=2570', pageTitle: 'คณะและสาขาที่เปิดรับ ปริญญาตรี ปีการศึกษา 2570', tileIndex: 0, ...screen,
    versions: [{ id: 'v', capturedAt: '2026-12-01T00:00:00Z', blurState: 'done', imageKeyFull: 'images/full/a.webp', imageKeyPublic: 'images/public/b.webp', width: 1440, height: 900 }],
  }],
  ...extra,
}));

test('a page is named by the menu entry that led to it, and a library.json without the field still reads', () => {
  const named = (screen, product) => {
    const query = createLibraryQuery(withWords(screen, product));
    return [query.listScreens({ access: 'public' })[0].pageName, query.listProducts({ access: 'public' })[0].name];
  };
  assert.deepEqual(named({ pageMenu: 'คณะ/สาขาที่เปิดรับ' }, {}), ['Courses', 'Sripatum University']);
  assert.deepEqual(named({ pageMenu: null }, { siteNames: null }), ['คณะและสาขาที่เปิดรับ ปริญญาตรี ปีการศึกษา 2570', 'Sripatum University']);
  assert.deepEqual(named({}, {}), ['คณะและสาขาที่เปิดรับ ปริญญาตรี ปีการศึกษา 2570', 'Sripatum University']);
});

test('a site is named by the English name its home page declares, and sites.tsv still wins', () => {
  const declared = { ogSiteName: 'Bangkok Insurance', applicationName: null, jsonLdName: 'บริษัท กรุงเทพประกันภัย จำกัด (มหาชน)', jsonLdAlternateName: ['BKI'] };
  const nameOf = (product) => createLibraryQuery({ ...library, products: [product], screens: library.screens.map((screen) => ({ ...screen, productId: product.id })) }).listProducts({ access: 'public' })[0].name;
  const bki = { id: 'bangkokinsurance.co.th', name: 'บริษัท กรุงเทพประกันภัย จำกัด (มหาชน) :', domain: 'bangkokinsurance.co.th' };
  assert.equal(nameOf({ ...bki, siteNames: declared }), 'Bangkok Insurance');
  assert.equal(nameOf({ ...bki, siteNames: null }), 'bangkokinsurance.co.th');
  assert.equal(nameOf({ ...bki }), 'bangkokinsurance.co.th');
  const ktc = { id: 'ktc.co.th', name: 'ktc.co.th', domain: 'ktc.co.th', siteNames: { ...declared, ogSiteName: 'KTC Card Centre' } };
  assert.equal(nameOf(ktc), 'KTC');
});
