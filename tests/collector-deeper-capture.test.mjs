// The collector's page picker, site selection and ledger migration, with no browser and no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickPages, SECONDARY_KINDS } from '../collector/page-capture.mjs';
import { selectSites } from '../collector/select-sites.mjs';
import { migrateLedger, entryAfterCapture, reopenCappedSites, pagesToAdd, FREE_EXTRA_PAGES, MAX_IDLE_ROUNDS } from '../collector/ledger.mjs';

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

test('backfill takes only ledger hosts that are not complete', () => {
  const ledger = {
    'a.co.th': { capturedOn: '2026-11-01', kinds: { home: 'https://a.co.th/' }, complete: true },
    'b.co.th': { capturedOn: '2026-11-02', kinds: { home: 'https://www.b.co.th/' }, complete: false, lastBackfillOn: '2026-11-08', backfillRuns: 1 },
    'c.co.th': { capturedOn: '2026-11-03', kinds: { home: 'https://c.co.th/' }, complete: false },
  };
  const { sites, skipped } = selectSites(queue, { ...noSkips, ledger }, { mode: 'backfill', limit: 15 });
  assert.deepEqual(sites.map((s) => s.host), ['c.co.th', 'b.co.th']);
  assert.equal(skipped.complete, 1);
});

// Intent: THUL-12 part deepen-sites: the sites with the most layouts left go first, and every site gets a round before any gets a second.
test('backfill gives every site a round before a second, and in a round the site with the most pages left goes first', () => {
  const site = (more, runs, held = 5, extra = {}) => ({ capturedOn: '2026-11-01', kinds: Object.fromEntries(Array.from({ length: held }, (_, i) => [i === 0 ? 'home' : `page-${i}`, `https://x.co.th/${i}`])), complete: false, ...(more !== undefined && { moreToTry: more }), ...(runs && { backfillRuns: runs }), ...extra });
  const ledger = {
    'second-round-many.co.th': site(900, 1),
    'few-left.co.th': site(2, 0),
    'many-left.co.th': site(40, 0),
    'unknown-small.co.th': site(undefined, 0, 12),
    'unknown-tiny.co.th': site(undefined, 0, 3),
    'tie-a.co.th': site(40, 0, 9, { lastBackfillOn: '2026-11-05' }),
  };
  const { sites } = selectSites([], { ...noSkips, ledger }, { mode: 'backfill', limit: 15 });
  // the unknown ones (any number may be left) first, holding the fewest pages first; then by pages left; the round after all of those
  assert.deepEqual(sites.map((s) => s.host), ['unknown-tiny.co.th', 'unknown-small.co.th', 'many-left.co.th', 'tie-a.co.th', 'few-left.co.th', 'second-round-many.co.th']);
});

// Intent: THUL-16 review, "no change to the live library before consent": without deepening the order is the old one, least recently
// backfilled first, whatever rounds or layouts a site has left.
test('without deepening, backfill keeps the old order', () => {
  const site = (extra) => ({ capturedOn: '2026-11-01', kinds: { home: 'https://x.co.th/' }, complete: false, ...extra });
  const ledger = {
    'recent.co.th': site({ lastBackfillOn: '2026-11-09', backfillRuns: 0, moreToTry: 50 }),
    'old.co.th': site({ lastBackfillOn: '2026-11-02', backfillRuns: 2, moreToTry: 1 }),
  };
  const order = (deepen) => selectSites([], { ...noSkips, ledger }, { mode: 'backfill', limit: 5, deepen }).sites.map((s) => s.host);
  assert.deepEqual(order(false), ['old.co.th', 'recent.co.th']);
  assert.deepEqual(order(true), ['recent.co.th', 'old.co.th']);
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

test('a new capture records its kinds; a backfill adds to them and marks the host complete with the reason', () => {
  const first = entryAfterCapture(undefined, { today: '2026-11-08', out: '/caps/2', runId: 'r2', captured: { home: 'h', fund: 'f' }, complete: false, backfill: false });
  assert.deepEqual(first, { capturedOn: '2026-11-08', out: '/caps/2', runId: 'r2', kinds: { home: 'h', fund: 'f' }, complete: false });
  const second = entryAfterCapture(first, { today: '2026-11-09', out: '/caps/3', runId: 'r3', captured: { faq: 'q' }, complete: true, closedBy: 'no links left', moreToTry: 0, backfill: true });
  assert.deepEqual(second.kinds, { home: 'h', fund: 'f', faq: 'q' });
  assert.equal(second.complete, true);
  assert.equal(second.closedBy, 'no-links');
  assert.equal(second.moreToTry, 0);
  assert.equal(second.out, '/caps/2', 'the first capture folder stays on the entry');
  assert.equal(second.lastBackfillOn, '2026-11-09');
});

// Intent: THUL-12 part deepen-sites, "stays open until it has no new layout, reaches the ceiling, or the storage stop holds".
// The limit of 3 backfills closed sites that still had pages (THUL-14).
test('a site that takes pages stays open past 3 backfills, and closes when it is full or has no new layout', () => {
  let entry = { capturedOn: '2026-11-01', out: '/c', runId: 'r', kinds: { home: 'h' }, complete: false };
  for (let i = 1; i <= 8; i++) {
    entry = entryAfterCapture(entry, { today: '2026-11-02', out: '/c', runId: 'r', captured: { [`page-${i}`]: `u${i}` }, complete: false, moreToTry: 30 - i, backfill: true });
    assert.equal(entry.complete, false, `open after backfill ${i}`);
  }
  assert.equal(entry.backfillRuns, 8);
  assert.equal(entry.moreToTry, 22);
  const full = entryAfterCapture(entry, { today: '2026-11-03', out: '/c', runId: 'r', captured: { 'page-9': 'u9' }, complete: true, closedBy: 'ceiling', backfill: true });
  assert.deepEqual([full.complete, full.closedBy], [true, 'ceiling']);
  const same = entryAfterCapture(entry, { today: '2026-11-03', out: '/c', runId: 'r', captured: {}, complete: true, closedBy: 'no new layout', backfill: true });
  assert.deepEqual([same.complete, same.closedBy], [true, 'no-new-layout']);
});

// A site that is down, or turns the runner away, would otherwise cost a try every day for good.
test('a site that gives nothing for 3 backfills in a row is closed, and one page in between starts the count again', () => {
  const round = (entry, captured) => entryAfterCapture(entry, { today: '2026-11-02', out: '/c', runId: 'r', captured, complete: false, backfill: true });
  let entry = { capturedOn: '2026-11-01', out: '/c', runId: 'r', kinds: { home: 'h' }, complete: false };
  for (let i = 1; i < MAX_IDLE_ROUNDS; i++) { entry = round(entry, {}); assert.equal(entry.complete, false, `idle round ${i}`); }
  entry = round(entry, { 'page-1': 'u' });
  assert.equal(entry.idleRounds, 0);
  for (let i = 1; i < MAX_IDLE_ROUNDS; i++) entry = round(entry, {});
  assert.equal(entry.complete, false);
  entry = round(entry, {});
  assert.deepEqual([entry.complete, entry.closedBy], [true, 'idle']);
});

// Intent: the review of THUL-16, "keep the old scheduled behavior" until the owner agrees: without deepening a site closes after 3 backfills.
test('without deepening a site is closed, with no reason, after 3 backfills, and deepening later opens it', () => {
  let entry = { capturedOn: '2026-11-01', out: '/c', runId: 'r', kinds: { home: 'h' }, complete: false };
  const round = (n) => entryAfterCapture(entry, { today: '2026-11-02', out: '/c', runId: 'r', captured: { [`page-${n}`]: `u${n}` }, complete: false, backfill: true, deepen: false });
  for (let i = 1; i <= 2; i++) { entry = round(i); assert.equal(entry.complete, false); }
  entry = round(3);
  assert.deepEqual([entry.complete, entry.closedBy], [true, undefined]);
  assert.equal(reopenCappedSites({ 'a.co.th': entry }, '2026-12-27').reopened, 1);
});

// A visit cut short by the clock says nothing about the site, so it is not one of the idle rounds that close it.
test('a visit stopped by time that took nothing is not an idle round', () => {
  const start = { capturedOn: '2026-11-01', out: '/c', runId: 'r', kinds: { home: 'h' }, complete: false, idleRounds: MAX_IDLE_ROUNDS - 1 };
  const visit = (interrupted) => entryAfterCapture(start, { today: '2026-11-02', out: '/c', runId: 'r', captured: {}, complete: false, interrupted, backfill: true });
  assert.deepEqual([visit(true).idleRounds, visit(true).complete], [MAX_IDLE_ROUNDS - 1, false]);
  assert.deepEqual([visit(false).idleRounds, visit(false).complete], [MAX_IDLE_ROUNDS, true]);
});

// Intent: the captain's free-10 choice, "เพิ่มเว็บละไม่เกิน 10 หน้า": more pages in all for a site, not 10 for every visit.
test('a site is offered 10 more pages in all, counted from the depth it had when deepening began, and never past 30', () => {
  const kinds = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, `u${i}`]));
  assert.equal(FREE_EXTRA_PAGES, 10);
  assert.equal(pagesToAdd({ kinds: kinds(12) }, 10), 10, 'not yet deepened: starts from what it holds');
  assert.equal(pagesToAdd({ kinds: kinds(12) }, 4), 4, 'a visit may be smaller');
  assert.equal(pagesToAdd({ kinds: kinds(17), deepenFrom: 12 }, 10), 5, '5 of the 10 are used');
  assert.equal(pagesToAdd({ kinds: kinds(22), deepenFrom: 12 }, 10), 0);
  assert.equal(pagesToAdd({ kinds: kinds(25), deepenFrom: 25 }, 10), 5, 'the ceiling of 30 is the other limit');
  assert.equal(pagesToAdd({ kinds: kinds(30), deepenFrom: 30 }, 10), 0);
  // the depth is fixed by the first backfill and not moved by later ones
  const first = entryAfterCapture({ capturedOn: '2026-11-01', out: '/c', runId: 'r', kinds: kinds(12), complete: false }, { today: '2026-11-02', out: '/c', runId: 'r', captured: { a: 'u', b: 'v' }, complete: false, backfill: true });
  const second = entryAfterCapture(first, { today: '2026-11-03', out: '/c', runId: 'r', captured: { c: 'w' }, complete: false, backfill: true });
  assert.deepEqual([first.deepenFrom, second.deepenFrom], [12, 12]);
  assert.equal(pagesToAdd(second, 10), 7);
});

test('the sites the limit of 3 backfills closed are opened once; a site closed for a reason is left shut', () => {
  const kinds = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, `u${i}`]));
  const ledger = {
    'capped.co.th': { capturedOn: '2026-11-01', kinds: kinds(12), complete: true, backfillRuns: 3 },
    // closed by a visit that found no new layout, before the reason was kept: not the limit's doing
    'closed-on-first-capture.co.th': { capturedOn: '2026-11-01', kinds: kinds(7), complete: true },
    'closed-by-first-backfill.co.th': { capturedOn: '2026-11-01', kinds: kinds(9), complete: true, backfillRuns: 1 },
    'no-reason-full.co.th': { capturedOn: '2026-11-01', kinds: kinds(30), complete: true, backfillRuns: 1 },
    'shut-for-a-reason.co.th': { capturedOn: '2026-11-01', kinds: kinds(12), complete: true, closedBy: 'no-new-layout', backfillRuns: 5 },
    'open.co.th': { capturedOn: '2026-11-01', kinds: kinds(4), complete: false, backfillRuns: 2 },
  };
  const { ledger: next, reopened } = reopenCappedSites(ledger, '2026-12-27');
  assert.equal(reopened, 1);
  assert.deepEqual(next['capped.co.th'], { ...ledger['capped.co.th'], complete: false, backfillRuns: 0, idleRounds: 0, deepenFrom: 12, earlierBackfillRuns: 3, reopenedOn: '2026-12-27' });
  for (const host of ['closed-on-first-capture.co.th', 'closed-by-first-backfill.co.th', 'no-reason-full.co.th', 'shut-for-a-reason.co.th', 'open.co.th']) assert.deepEqual(next[host], ledger[host]);
  assert.equal(reopenCappedSites(next, '2026-12-28').reopened, 0, 'a second opening changes nothing');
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
