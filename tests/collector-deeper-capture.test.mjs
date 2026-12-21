// The collector's page picker, site selection and ledger migration, with no browser and no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickPages, SECONDARY_KINDS } from '../collector/page-capture.mjs';
import { selectSites } from '../collector/select-sites.mjs';
import { migrateLedger, entryAfterCapture, MAX_BACKFILL_RUNS } from '../collector/ledger.mjs';

const HOME = 'https://www.example.co.th/';
const link = (path, text, inNav = true) => ({ href: `https://www.example.co.th${path}`, text, inNav });
const kindsOf = (picks) => Object.fromEntries(picks.map((p) => [p.kind, new URL(p.url).pathname]));

const THAI_BANK_LINKS = [
  link('/th/login', 'เข้าสู่ระบบ'),
  link('/th/products', 'ผลิตภัณฑ์'),
  link('/th/products/credit-card/platinum', 'บัตรเครดิตแพลทินัม', false),
  link('/th/fees', 'ค่าธรรมเนียม'),
  link('/th/open-account', 'เปิดบัญชี'),
  link('/th/help', 'คำถามที่พบบ่อย'),
  link('/th/contact-us', 'ติดต่อเรา'),
  link('/th/news', 'ข่าวสาร'),
  link('/th/news/2026/new-app-launch', 'เปิดตัวแอปใหม่', false),
  link('/th/about', 'เกี่ยวกับเรา'),
  link('/th/careers', 'ร่วมงานกับเรา'),
  link('/th/promotions', 'โปรโมชัน'),
  link('/docs/annual-report.pdf', 'รายงานประจำปี'),
  link('/th/register', 'สมัครสมาชิก'),
  { href: 'https://other-site.com/about', text: 'about', inNav: true },
  { href: 'mailto:hello@example.co.th', text: 'อีเมล', inNav: true },
];

test('picks one page of each kind from a Thai bank link list', () => {
  const picks = kindsOf(pickPages(HOME, THAI_BANK_LINKS, []));
  assert.deepEqual(picks, {
    fund: '/th/products',
    product: '/th/products/credit-card/platinum',
    pricing: '/th/fees',
    account: '/th/open-account',
    faq: '/th/help',
    contact: '/th/contact-us',
    news: '/th/news',
    article: '/th/news/2026/new-app-launch',
    about: '/th/about',
    careers: '/th/careers',
    promotions: '/th/promotions',
  });
  assert.equal(Object.keys(picks).length, SECONDARY_KINDS.length);
});

test('never opens sign-in, register, PDF, other-host or non-web links', () => {
  const urls = pickPages(HOME, THAI_BANK_LINKS, []).map((p) => p.url).join(' ');
  assert.doesNotMatch(urls, /login|register|\.pdf|other-site|mailto/);
});

test('skips pages robots.txt disallows', () => {
  const picks = kindsOf(pickPages(HOME, THAI_BANK_LINKS, [{ allow: false, val: '/th/careers' }]));
  assert.equal(picks.careers, undefined);
  assert.equal(picks.about, '/th/about');
});

test('prefers a nav link over a body link and a text match over a path-only match', () => {
  const links = [link('/blog-about-us-2', 'อ่านต่อ', false), link('/company', 'เกี่ยวกับเรา', true)];
  assert.equal(kindsOf(pickPages(HOME, links, [])).about, '/company');
});

test('does not mistake a gold-price page, a cookie policy or an author page for pricing, about or news', () => {
  const links = [link('/gold', 'ราคาทองคำวันนี้'), link('/cookies-policy', 'นโยบายเกี่ยวกับคุกกี้'), link('/author/assetinsight', 'บทความ Asset Insight')];
  assert.deepEqual(pickPages(HOME, links, []), []);
});

test('one page serves one kind, and a site with few links gets few picks', () => {
  const picks = pickPages(HOME, [link('/contact', 'Contact'), link('/faq', 'FAQ')], []);
  assert.deepEqual(kindsOf(picks), { faq: '/faq', contact: '/contact' });
});

test('picks only the kinds a site is missing and never repeats a captured page', () => {
  const have = { home: HOME, fund: 'https://www.example.co.th/th/products', account: 'https://www.example.co.th/th/about' };
  const picks = pickPages(HOME, THAI_BANK_LINKS, [], have);
  const found = kindsOf(picks);
  assert.equal(found.fund, undefined);
  assert.equal(found.account, undefined);
  assert.equal(found.about, undefined, 'the about page was captured earlier as kind account');
  assert.equal(found.pricing, '/th/fees');
});

// Intent: a page is captured once. A site captured on its bare domain is backfilled from www when the domain stops answering.
test('does not pick a page again from www when the bare domain already gave it', () => {
  const have = { home: 'https://example.co.th/', account: 'https://example.co.th/th/about' };
  assert.equal(kindsOf(pickPages(HOME, THAI_BANK_LINKS, [], have)).about, undefined);
});

// ---------- site selection ----------
const noSkips = { blocklist: new Set(), quarantine: new Set(), ledger: {}, doneToday: new Set() };
const queue = ['https://a.co.th/', JSON.stringify({ url: 'https://www.b.co.th/', host: 'b.co.th' }), 'c.co.th', 'https://d.co.th/'];

test('new mode takes queue hosts that are not in the ledger, up to the limit', () => {
  const ledger = { 'a.co.th': { capturedOn: '2026-11-01', kinds: { home: 'https://a.co.th/' }, complete: false } };
  const { sites, skipped } = selectSites(queue, { ...noSkips, ledger }, { mode: 'new', limit: 2 });
  assert.deepEqual(sites.map((s) => s.host), ['b.co.th', 'c.co.th']);
  assert.equal(skipped.captured, 1);
});

// Intent: issue #93. The seed step knows where a site's Thai pages are, and the collector must hear it.
test('the address the seed step found a site at goes with the site', () => {
  const lines = ['{"url":"https://webike.net/","host":"webike.net","source":"crux","sourceAddress":"https://thai.webike.net"}'];
  const webike = { host: 'webike.net', url: 'https://webike.net/', sourceAddress: 'https://thai.webike.net' };
  assert.deepEqual(selectSites(lines, noSkips, { mode: 'new', limit: 1 }).sites, [webike]);
  const ledger = { 'webike.net': { capturedOn: '2026-11-01', kinds: {}, complete: false } };
  assert.deepEqual(selectSites(lines, { ...noSkips, ledger }, { mode: 'backfill', limit: 1 }).sites, [webike]);
});

test('backfill takes only ledger hosts that are not complete, least recently backfilled first', () => {
  const ledger = {
    'a.co.th': { capturedOn: '2026-11-01', kinds: { home: 'https://a.co.th/' }, complete: true },
    'b.co.th': { capturedOn: '2026-11-02', kinds: { home: 'https://www.b.co.th/' }, complete: false, lastBackfillOn: '2026-11-08' },
    'c.co.th': { capturedOn: '2026-11-03', kinds: { home: 'https://c.co.th/' }, complete: false },
  };
  const { sites, skipped } = selectSites(queue, { ...noSkips, ledger }, { mode: 'backfill', limit: 15 });
  assert.deepEqual(sites.map((s) => s.host), ['c.co.th', 'b.co.th']);
  assert.equal(skipped.complete, 1);
});

test('backfill skips blocked, quarantined and done-today hosts, and falls back to the queue URL for the home page', () => {
  const ledger = Object.fromEntries(['a.co.th', 'b.co.th', 'c.co.th', 'd.co.th'].map((h) => [h, { capturedOn: '2026-11-01', kinds: {}, complete: false }]));
  const skip = { blocklist: new Set(['a.co.th']), quarantine: new Set(['b.co.th']), ledger, doneToday: new Set(['c.co.th']) };
  const { sites } = selectSites(queue, skip, { mode: 'backfill', limit: 15 });
  assert.deepEqual(sites, [{ host: 'd.co.th', url: 'https://d.co.th/' }]);
});

test('backfill skips a ledger host with no known home page', () => {
  const ledger = { 'gone.co.th': { capturedOn: '2026-11-01', kinds: {}, complete: false } };
  const { sites, skipped } = selectSites(queue, { ...noSkips, ledger }, { mode: 'backfill', limit: 15 });
  assert.deepEqual(sites, []);
  assert.equal(skipped.noHome, 1);
});

test('an unknown mode is an error', () => {
  assert.throws(() => selectSites(queue, noSkips, { mode: 'both', limit: 1 }), /unknown mode/);
});

// ---------- ledger ----------
const result = (site, pageKind, viewport, extra = {}) => ({ site, pageKind, viewport, url: `https://${site}/${pageKind}`, status: 200, textLen: 5000, shot: 'ok', ...extra });
const folderResults = {
  sites: [],
  results: [
    result('a.co.th', 'home', 'probe-default'),
    result('a.co.th', 'home', 'desktop'), result('a.co.th', 'home', 'mobile'),
    result('a.co.th', 'fund', 'desktop'), result('a.co.th', 'fund', 'mobile'),
    result('a.co.th', 'account', 'desktop', { shot: 'error: timeout' }), result('a.co.th', 'account', 'mobile', { status: 503 }),
    result('b.co.th', 'home', 'desktop'), result('b.co.th', 'home', 'mobile'),
  ],
};

test('migration gives an older entry the kinds that have good shots in its capture folder', () => {
  const ledger = { 'a.co.th': { capturedOn: '2026-11-07', out: '/caps/1', runId: 'r1' }, 'b.co.th': { capturedOn: '2026-11-07', out: '/caps/1', runId: 'r1' } };
  let reads = 0;
  const { ledger: migrated, migrated: count } = migrateLedger(ledger, () => { reads++; return folderResults; });
  assert.equal(count, 2);
  assert.equal(reads, 1, 'each capture folder is read once');
  assert.deepEqual(Object.keys(migrated['a.co.th'].kinds), ['home', 'fund']);
  assert.deepEqual(Object.keys(migrated['b.co.th'].kinds), ['home']);
  assert.equal(migrated['a.co.th'].complete, false);
  assert.equal(migrated['a.co.th'].runId, 'r1', 'the old fields are kept');
});

test('migration leaves entries that already have kinds alone, and refuses to guess when the folder is gone', () => {
  const done = { 'a.co.th': { capturedOn: '2026-11-08', kinds: { home: 'x' }, complete: true } };
  assert.deepEqual(migrateLedger(done, () => { throw new Error('should not read'); }), { ledger: done, migrated: 0 });
  assert.throws(() => migrateLedger({ 'z.co.th': { capturedOn: '2026-11-07', out: '/gone' } }, () => null), /no results\.json/);
});

test('a new capture records its kinds; a backfill adds to them and marks the host complete', () => {
  const first = entryAfterCapture(undefined, { today: '2026-11-08', out: '/caps/2', runId: 'r2', captured: { home: 'h', fund: 'f' }, complete: false, backfill: false });
  assert.deepEqual(first, { capturedOn: '2026-11-08', out: '/caps/2', runId: 'r2', kinds: { home: 'h', fund: 'f' }, complete: false });
  const second = entryAfterCapture(first, { today: '2026-11-09', out: '/caps/3', runId: 'r3', captured: { faq: 'q' }, complete: true, backfill: true });
  assert.deepEqual(second.kinds, { home: 'h', fund: 'f', faq: 'q' });
  assert.equal(second.complete, true);
  assert.equal(second.out, '/caps/2', 'the first capture folder stays on the entry');
  assert.equal(second.lastBackfillOn, '2026-11-09');
});

test('a host that is still incomplete after the last allowed backfill is marked complete', () => {
  let entry = { capturedOn: '2026-11-01', out: '/c', runId: 'r', kinds: { home: 'h' }, complete: false };
  for (let i = 0; i < MAX_BACKFILL_RUNS; i++) {
    assert.equal(entry.complete, false);
    entry = entryAfterCapture(entry, { today: `2026-11-0${i + 2}`, out: '/c', runId: 'r', captured: {}, complete: false, backfill: true });
  }
  assert.equal(entry.complete, true);
});

// Intent: THUL-34's answer. Sites listed in data/site-editions.tsv are captured again from their Thai address, though the
// ledger says they are done, and their old pages are not added to meanwhile.
test('a site with a Thai address goes before the queue until it is captured from there, and is not backfilled before', () => {
  const editions = new Map([
    ['my-best.com', { address: 'https://th.my-best.com/', keepOld: false }],
    ['sec.or.th', { address: null, keepOld: false }],
  ]);
  const captured = (home, more) => ({ capturedOn: '2026-12-03', kinds: { home }, complete: false, ...more });
  const queue = ['{"url":"https://new.co.th/"}', '{"url":"https://my-best.com/"}', '{"url":"https://www.sec.or.th/"}'];
  const pick = (mode, ledger) => selectSites(queue, { blocklist: new Set(), quarantine: new Set(), doneToday: new Set(), ledger, editions }, { mode, limit: 5 })
    .sites.map((site) => [site.host, site.url]);
  const old = { 'my-best.com': captured('https://my-best.com/'), 'sec.or.th': captured('https://www.sec.or.th/') };

  assert.deepEqual(pick('new', old), [['my-best.com', 'https://th.my-best.com/'], ['new.co.th', 'https://new.co.th/']]);
  assert.deepEqual(pick('backfill', old), []);

  const done = { ...old, 'my-best.com': captured('https://th.my-best.com/', { edition: 'https://th.my-best.com/' }) };
  assert.deepEqual(pick('new', done), [['new.co.th', 'https://new.co.th/']]);
  assert.deepEqual(pick('backfill', done), [['my-best.com', 'https://th.my-best.com/']]);
});
