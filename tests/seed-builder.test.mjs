// Seed list builder (#26): CrUX Thailand extract + seed clusters -> Products.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeedList, parseCruxCsv, CATEGORIES } from '../src/seed-list-builder.mjs';
import { assignCategory } from '../src/category-rules.mjs';
import { createHttpProbe } from '../src/origin-probe.mjs';
import { createStore } from '../src/store.mjs';
import { freshTestStore } from './support/test-store.mjs';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const fixtureCrux = () => parseCruxCsv(fs.readFileSync(path.join(FIXTURES, 'crux-th.csv'), 'utf8'));

// Probe answers keyed by origin; a missing origin means the site did not answer.
function fakeProbe(answers) {
  const probed = [];
  const probe = async (origin) => {
    probed.push(origin);
    return answers[origin] ?? null;
  };
  return { probe, probed };
}

const FIXTURE_PROBE_ANSWERS = {
  'https://www.google.com': { lang: 'en', title: 'Google' },
  'https://www.thai-shop.co.th': { lang: 'en', title: 'Thai Shop online store', siteName: 'Thai Shop' },
  'https://thai-lang.com': { lang: 'th-TH', title: 'Thai Lang' },
  'https://thai-title.com': { lang: '', title: 'ข่าวล่าสุดวันนี้' },
  'https://www.blocked.co.th': { lang: 'th', title: 'blocked' },
  'https://news.blocked.co.th': { lang: 'th', title: 'blocked' },
  'https://www.rd.go.th': { lang: 'th', title: 'กรมสรรพากร' },
  'https://www.ku.ac.th': { lang: 'th', title: 'Kasetsart University' },
  'https://slot-ufa.com': { lang: 'th', title: 'สล็อต เว็บตรง' },
  'https://www.finnomena.com': { lang: 'th', title: 'FINNOMENA' },
  'https://english-only.net': { lang: 'en', title: 'English only' },
};

const fixtureBuild = (extra = {}) => {
  const { probe, probed } = fakeProbe(FIXTURE_PROBE_ANSWERS);
  return buildSeedList({ cruxOrigins: fixtureCrux(), probe, ...extra }).then((products) => ({ products, probed }));
};
const byDomain = (products) => Object.fromEntries(products.map((p) => [p.domain, p]));

test('non-Thai origins are dropped; .th and Thai-language probes are kept', async () => {
  const { products } = await fixtureBuild();
  const domains = products.map((p) => p.domain).sort();

  assert.ok(domains.includes('thai-shop.co.th'), '.th kept even though the page says lang=en');
  assert.ok(domains.includes('thai-lang.com'), 'lang=th probe kept');
  assert.ok(domains.includes('thai-title.com'), 'Thai-script title kept when lang is missing');
  assert.ok(!domains.includes('google.com'), 'lang=en .com dropped');
  assert.ok(!domains.includes('english-only.net'), 'lang=en .net dropped');
  assert.ok(!domains.includes('down.co.th'), 'origin that did not answer the probe dropped');
  assert.ok(!domains.includes('slot-ufa.com'), 'gambling site excluded');
});

test('origins collapse to one Product per domain, keeping the best CrUX rank', async () => {
  const { products } = await fixtureBuild();
  const shop = products.filter((p) => p.domain === 'thai-shop.co.th');
  const rd = products.filter((p) => p.domain === 'rd.go.th');

  assert.equal(shop.length, 1);
  assert.deepEqual(
    { ...shop[0] },
    { domain: 'thai-shop.co.th', name: 'Thai Shop', category: 'E-commerce/Marketplace', kinds: ['website'], source: 'crux', cruxRank: 1000 },
  );
  assert.equal(rd.length, 1);
  assert.equal(rd[0].cruxRank, 5000);
});

// Intent: issue #93. The probe reads thai.webike.net, but only webike.net, a Japanese shop, went on to the capture queue. In the
// refresh of 2026-12-20 the shop got no slot, though it was still waiting in the queue. Addresses and titles read that day.
test('the address of a Thai page is reported when it is neither the domain nor www, also for a site that gets no slot', async () => {
  const { probe } = fakeProbe({
    'https://th.my-best.com': { lang: 'th', title: 'mybest - ให้ทุกการเลือกเป็นสิ่งที่ดีที่สุด' },
    'https://thai.webike.net': { lang: 'th', title: 'Webike Thailand ร้านอะไหล่มอเตอร์ไซค์และอุปกรณ์ขับขี่ที่ใหญ่ที่สุดในประเทศไทย - Webike Thailand' },
    'https://www.finnomena.com': { lang: 'th', title: 'FINNOMENA' },
    'https://sanook.com': { lang: 'th', title: 'Sanook.com : รู้ข่าวก่อนใคร ที่นี่' },
    'https://access.line.me': { lang: 'en', title: 'LINE Login' },
  });
  const cruxOrigins = ['https://th.my-best.com', 'https://thai.webike.net', 'https://www.finnomena.com', 'https://sanook.com', 'https://access.line.me']
    .map((origin) => ({ origin, rank: 5000 }));
  const found = [];
  const products = await buildSeedList({ cruxOrigins, probe, perCategory: 1, total: 1, onSourceAddress: (address) => found.push(address) });
  assert.ok(!byDomain(products)['webike.net']);
  assert.deepEqual(found, [
    { domain: 'my-best.com', sourceAddress: 'https://th.my-best.com' },
    { domain: 'webike.net', sourceAddress: 'https://thai.webike.net' },
  ]);
});

test('categories come from domain rules, page title and the override file', async () => {
  const { products } = await fixtureBuild({ overrides: { 'finnomena.com': 'Fintech/Investment', 'thai-lang.com': 'Travel/Transport' } });
  const got = byDomain(products);

  assert.equal(got['rd.go.th'].category, 'Government/State');
  assert.equal(got['ku.ac.th'].category, 'Education');
  assert.equal(got['thai-title.com'].category, 'Media/News');
  assert.equal(got['finnomena.com'].category, 'Fintech/Investment');
  assert.equal(got['thai-lang.com'].category, 'Travel/Transport');
  for (const p of products) assert.ok(CATEGORIES.includes(p.category), `${p.domain}: ${p.category}`);
});

test('category rules: suffix, Thai and English keywords, fallback to Other', () => {
  assert.equal(assignCategory({ domain: 'police.go.th' }), 'Government/State');
  assert.equal(assignCategory({ domain: 'cmu.ac.th' }), 'Education');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'ธนาคารออนไลน์' }), 'Banking');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'Best Hotel deals', keywords: 'travel, flight' }), 'Travel/Transport');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'โรงพยาบาลกรุงเทพ' }), 'Health');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'Hello' }), 'Other');
  assert.equal(assignCategory({ domain: 'bigslot88.com', title: 'Welcome' }), 'excluded');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'ธนาคาร' }, { 'x.co.th': 'Telecom' }), 'Telecom');
  assert.equal(assignCategory({ domain: 'cinema.com', title: 'โปรแกรมหนัง รอบฉาย' }), 'Other', 'กรม inside โปรแกรม is not a ministry');
});

test('category rules exclude piracy and gambling look-alikes seen in CrUX Thailand', () => {
  for (const page of [
    { domain: 'fin-manga.com', title: 'อ่านมังงะ' },
    { domain: 'doujinxhub.net', title: 'อ่านโดจินแปลไทย' },
    { domain: 'anime-hit.com', title: '' },
    { domain: 'huay-king.com', title: '' },
    { domain: 'fox888.vip', title: '' },
    { domain: 'heng2525.pub', title: '' },
    { domain: 'pg333.cool', title: '' },
    { domain: 'seriedays.com', title: 'ดูซีรี่ย์ออนไลน์ ซีรี่ย์ใหม่' },
  ]) assert.equal(assignCategory(page), 'excluded', page.domain);
  assert.equal(assignCategory({ domain: 'jib.co.th', title: '' }), 'Other', 'a .co.th shop with no signals stays');
});

test('category rules match English keywords as whole words or whole hostname labels, not as pieces of a longer word', () => {
  assert.equal(assignCategory({ domain: 'business.co.th', title: 'Business news' }), 'Media/News', 'business is not bus');
  assert.equal(assignCategory({ domain: 'business.co.th', title: 'Our company' }), 'Other', 'business is not bus');
  assert.equal(assignCategory({ domain: 'simple.co.th', title: 'Simple living' }), 'Other', 'simple is not sim');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'Buy a sim card' }), 'Telecom', 'sim as a word still counts');
  assert.equal(assignCategory({ domain: 'xx.edu', title: '' }), 'Education', 'edu as a hostname label');
  assert.equal(assignCategory({ domain: 'edu-site.com', title: '' }), 'Education', 'edu as a part of a hyphenated label');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'A well educated crowd' }), 'Other', 'educated is not edu');
  assert.equal(assignCategory({ domain: 'tv.example.com', title: '' }), 'Media/News', 'tv as a hostname label');
  assert.equal(assignCategory({ domain: 'tvpool.com', title: '' }), 'Other', 'tvpool is not tv');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'Jav Script tips' }), 'excluded', 'jav as a word is still excluded');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'Javascript tutor' }), 'Education', 'javascript is not jav');
  assert.equal(assignCategory({ domain: 'slot-88.com', title: '' }), 'excluded', 'slot as a part of a hyphenated label');
  for (const domain of ['ufabet168.com', 'ufabet.com', 'slotxo.net', 'pgslot.co', 'betflik.com', 'bigslot88.com']) {
    assert.equal(assignCategory({ domain, title: '' }), 'excluded', `${domain} is a compound gambling name`);
  }
  for (const domain of ['business.co.th', 'alphabet.co.th', 'simple.in.th', 'timeslot.co.th', 'manufacture.co.th']) {
    assert.notEqual(assignCategory({ domain, title: '' }), 'excluded', `${domain} is a normal word`);
  }
  assert.equal(assignCategory({ domain: 'slotted.co.th', title: 'Slotted shelves' }), 'Other', 'slotted is not slot');
  assert.equal(assignCategory({ domain: 'x.co.th', title: 'ขนส่ง โรงพยาบาลกรุงเทพ' }), 'Health', 'Thai keywords still match inside Thai text');
});

const manyOrigins = (count) => Array.from({ length: count }, (_, i) => ({ origin: `https://site-${i}.co.th`, rank: 1000 + i }));

test('a run where nearly every probe errors fails loudly with the error count and a sample error', async () => {
  const probe = async () => { throw new Error('getaddrinfo ENOTFOUND offline'); };
  await assert.rejects(
    buildSeedList({ cruxOrigins: manyOrigins(120), probe, concurrency: 10 }),
    (error) => /\d+ of \d+ probes failed/.test(error.message) && error.message.includes('ENOTFOUND offline'),
  );
});

test('a few failing probes are skipped and counted, and the run still succeeds', async () => {
  const progress = [];
  const probe = async (origin) => {
    if (/site-(3|7)\./.test(origin)) throw new Error('connection reset');
    return { lang: 'th', title: 'ข่าว' };
  };
  const products = await buildSeedList({ cruxOrigins: manyOrigins(120), probe, concurrency: 10, onProgress: (p) => progress.push(p) });
  assert.equal(products.length, 118);
  assert.equal(progress.at(-1).probeErrors, 2);
});

// Intent: the weekly search was stopped at its 15-minute limit on GitHub on 2026-12-21, at 3120 of 6000 sites, because each group of
// 24 probes waited for its slowest site. Here one site answers only after every other one has.
test('a slow site holds up no other probe, and the Products keep their rank order', async () => {
  const origins = manyOrigins(60);
  let answered = 0;
  let restAnswered;
  const rest = new Promise((resolve) => { restAnswered = resolve; });
  const probe = async (origin) => {
    if (origin === origins[0].origin) await rest;
    else if (++answered === origins.length - 1) restAnswered();
    return { lang: 'th', title: 'ข่าว' };
  };
  const stuck = new Promise((_, reject) => { setTimeout(() => reject(new Error(`stuck after ${answered} other probes`)), 2000).unref(); });
  const products = await Promise.race([buildSeedList({ cruxOrigins: origins, probe, concurrency: 10 }), stuck]);
  assert.deepEqual(products.map((p) => p.domain), origins.map(({ origin }) => new URL(origin).hostname));
});

test('no more than the given number of sites is probed at once', async () => {
  let running = 0;
  let most = 0;
  const probe = async () => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => { setImmediate(resolve); });
    running--;
    return null;
  };
  await buildSeedList({ cruxOrigins: manyOrigins(60), probe, concurrency: 10 });
  assert.equal(most, 10);
});

test('about 40 Products per category, spare slots going to the biggest categories by CrUX rank', async () => {
  // Media/News: 300 origins at rank 1000; E-commerce: 250 at rank 5000; the other ten categories: 10 each at rank 10000
  // (one has 9), plus a worse-ranked Media/News tail that must lose to the better-ranked ones.
  const rows = [];
  const overrides = {};
  const add = (category, count, rank) => {
    for (let i = 0; i < count; i++) {
      const domain = `${category.replace(/\W+/g, '-').toLowerCase()}-${i}.co.th`;
      rows.push({ origin: `https://${domain}`, rank });
      overrides[domain] = category;
    }
  };
  const small = CATEGORIES.filter((c) => c !== 'Media/News' && c !== 'E-commerce/Marketplace');
  small.forEach((category, i) => add(category, i === 0 ? 9 : 10, 10000));
  add('E-commerce/Marketplace', 250, 5000);
  add('Media/News', 300, 1000);
  const tail = [];
  for (let i = 0; i < 50; i++) {
    const domain = `media-tail-${i}.co.th`;
    tail.push({ origin: `https://${domain}`, rank: 500000 });
    overrides[domain] = 'Media/News';
  }
  rows.splice(0, 0, ...tail); // listed first in the file, but ranked last

  const products = await buildSeedList({ cruxOrigins: rows, overrides, probe: async () => ({ lang: 'th', title: '' }) });
  const count = (category) => products.filter((p) => p.category === category).length;

  assert.equal(products.length, 500);
  small.forEach((category, i) => assert.equal(count(category), i === 0 ? 9 : 10, category));
  // 179 quota picks (40 + 40 + 99) leave 321 spare, shared one at a time with the biggest category first.
  assert.equal(count('Media/News'), 201);
  assert.equal(count('E-commerce/Marketplace'), 200);
  assert.ok(!products.some((p) => p.domain.startsWith('media-tail-')), 'worse-ranked origins lose to better-ranked ones');
});

test('per-category quota is capped at about 40 when every category is large', async () => {
  const rows = [];
  const overrides = {};
  CATEGORIES.forEach((category, c) => {
    for (let i = 0; i < 60; i++) {
      const domain = `c${c}-${i}.co.th`;
      rows.push({ origin: `https://${domain}`, rank: 1000 });
      overrides[domain] = category;
    }
  });
  const products = await buildSeedList({ cruxOrigins: rows, overrides, probe: async () => ({ lang: 'th', title: '' }) });
  const counts = CATEGORIES.map((category) => products.filter((p) => p.category === category).length);

  assert.equal(products.length, 500);
  for (const n of counts) assert.ok(n >= 40 && n <= 42, `per-category count ${n}`);
});

test('seed-cluster entries are added on top with source seed', async () => {
  const seedEntries = [
    { domain: 'dime.co.th', category: 'Fintech/Investment', cluster: 'finnomena-like' },
    { url: 'https://www.finnomena.com/', category: 'Fintech/Investment', name: 'Finnomena' },
  ];
  const { products } = await fixtureBuild({ seedEntries });
  const got = byDomain(products);

  assert.deepEqual({ ...got['dime.co.th'] }, {
    domain: 'dime.co.th', name: 'dime.co.th', category: 'Fintech/Investment', kinds: ['website'], source: 'seed', cruxRank: null,
  });
  assert.equal(got['finnomena.com'].source, 'seed', 'seed wins over crux');
  assert.equal(got['finnomena.com'].cruxRank, 10000, 'but keeps its CrUX rank');
  assert.equal(got['finnomena.com'].name, 'Finnomena');
  assert.equal(products.filter((p) => p.domain === 'finnomena.com').length, 1);
});

test('blocklisted domains never appear and are never probed', async () => {
  const seedEntries = [{ domain: 'seed-blocked.co.th', category: 'Other' }];
  const { products, probed } = await fixtureBuild({ seedEntries, blocklist: ['blocked.co.th', 'seed-blocked.co.th'] });
  const domains = products.map((p) => p.domain);

  assert.ok(!domains.some((d) => d.endsWith('blocked.co.th')), domains.join(','));
  assert.ok(!probed.some((o) => o.includes('blocked.co.th')), probed.join(','));
});

test('the builder makes no network call of its own when given a probe', async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(String(url)); throw new Error('no network in the builder'); };
  try {
    await fixtureBuild({ seedEntries: [{ domain: 'dime.co.th', category: 'Other' }] });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.deepEqual(calls, []);
});

test('the HTTP probe only fetches the origin itself and reads lang, title, keywords and site name', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="th"><head><title> ร้านค้า &amp; Shop </title>
      <meta name="keywords" content="ช้อป, ออนไลน์"><meta property="og:site_name" content="ShopTH"></head><body>x</body></html>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = (url, init) => { calls.push(String(url)); return realFetch(url, init); };
  try {
    const answer = await createHttpProbe({ timeoutMs: 5000 })(origin);
    assert.deepEqual(answer, { lang: 'th', title: 'ร้านค้า & Shop', keywords: 'ช้อป, ออนไลน์', description: '', siteName: 'ShopTH' });
    await assert.rejects(createHttpProbe({ timeoutMs: 1000 })('http://127.0.0.1:1'), 'unreachable origin is an error, not "no data"');
  } finally {
    globalThis.fetch = realFetch;
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(calls.map((u) => new URL(u).origin), [origin, 'http://127.0.0.1:1']);
});

test('the HTTP probe does not ask for Thai, so global sites answer in their own language', async () => {
  const server = http.createServer((req, res) => {
    const lang = /\bth\b/.test(req.headers['accept-language'] || '') ? 'th' : 'en';
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<html lang="${lang}"><head><title>Global</title></head></html>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const answer = await createHttpProbe({ timeoutMs: 5000 })(`http://127.0.0.1:${server.address().port}`);
    assert.equal(answer.lang, 'en');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('no paid API or LLM client is referenced by the seed builder code', () => {
  const repo = path.resolve(FIXTURES, '../..');
  const files = ['src/seed-list-builder.mjs', 'src/category-rules.mjs', 'src/origin-probe.mjs', 'src/domain-name.mjs', 'scripts/build-seed.mjs'];
  for (const file of files) {
    const code = fs.readFileSync(path.join(repo, file), 'utf8').toLowerCase();
    for (const banned of ['anthropic', 'openai', 'haiku', 'claude', 'bigquery', 'similarweb', 'api_key', 'apikey']) {
      assert.ok(!code.includes(banned), `${file} mentions ${banned}`);
    }
  }
});

let testStore;
before(async () => { testStore = await freshTestStore(); });
after(async () => { await testStore.db.end(); });

test('re-running updates existing Products instead of duplicating them', async () => {
  const store = createStore(testStore.db);
  const save = async (products) => { for (const p of products) await store.saveSeedProduct(p); };

  // a Product the daily capture already knew, as capture ingest writes it
  await testStore.db.query(`INSERT INTO product (name, domain, source) VALUES ('thai-shop.co.th', 'thai-shop.co.th', 'capture')`);
  await save((await fixtureBuild()).products);
  const first = (await testStore.db.query('SELECT count(*)::int AS n FROM product')).rows[0].n;

  await save((await fixtureBuild({ overrides: { 'thai-lang.com': 'Health' } })).products);
  const { rows } = await testStore.db.query('SELECT domain, name, category, kinds, source, crux_rank FROM product ORDER BY domain');

  assert.equal(rows.length, first);
  assert.equal(new Set(rows.map((r) => r.domain)).size, rows.length);
  const got = Object.fromEntries(rows.map((r) => [r.domain, r]));
  assert.equal(got['thai-lang.com'].category, 'Health', 'second run updated the category');
  assert.deepEqual(got['thai-shop.co.th'], {
    domain: 'thai-shop.co.th', name: 'Thai Shop', category: 'E-commerce/Marketplace', kinds: ['website'], source: 'crux', crux_rank: 1000,
  });
});
