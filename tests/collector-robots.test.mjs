// A robots.txt the collector cannot read (5xx, no answer) closes the site. It used to open the whole site.
// Intent: the approved plan for keeping banned and refusing sites out. No browser page is loaded from a closed site.
// Intent of the strike tests: issue #80. goal.com and 168sky.shop got strikes because the collecting computer's DNS did
// not know them, though public DNS did. The names below end in .test, which no DNS server knows.
// Intent of the www tests: baac.or.th hangs up on every request and www.baac.or.th is the bank's site, but the queue holds
// only the domain, so the bank was on its way into quarantine. This computer answers for localhost and its subdomains alike.
// Intent of the Thai address tests: issue #93. kex-express.com was quarantined although th.kex-express.com is the courier's Thai
// site, and my-best.com came into the library in Japanese.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadRobots, robotsAllows } from '../collector/page-capture.mjs';
import { isThaiSite } from '../collector/site-address.mjs';
import './support/fast-collector.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Read from www.baac.or.th on 2026-12-20. A page with under 200 characters counts as blocked.
const BAAC_HOME = `<!doctype html><html lang="th"><meta charset="utf-8"><title>ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร</title>
<h1>ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร</h1>
<p>ธ.ก.ส. ให้บริการสินเชื่อและผลิตภัณฑ์ทางการเงินเพื่อภาคเกษตรกรรม พัฒนาคุณภาพชีวิตและเสริมสร้างความเข้มแข็งให้แก่เกษตรกรไทย</p>
<p>ลูกค้าบุคคล ลูกค้าธุรกิจ ลูกค้าสหกรณ์ / กลุ่ม / องค์กร เกี่ยวกับ ธ.ก.ส. คลังความรู้ ติดต่อ</p>
<p>อัตราดอกเบี้ยเงินกู้ อัตราค่าบริการและค่าธรรมเนียม เอกสารข้อมูลสำคัญของผลิตภัณฑ์ (Sales Sheet) คำถามที่พบบ่อย</p>`;

// Home pages as the collector's browser read them on 2026-12-20: the start of their text, whether a login form is on screen, and
// their links, at most 60. The links lead to the real sites, which the collector does not follow from a page on this computer.
const REAL_PAGES = JSON.parse(fs.readFileSync(path.join(REPO, 'tests/fixtures/site-homes.json'), 'utf8'));
const escapeHtml = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
function homeOf(host) {
  const { lang, title, text, login, links } = REAL_PAGES[host];
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>${escapeHtml(title)}</title><p>${escapeHtml(text)}</p>
${login ? '<form><input name="user"><input name="password" type="password"></form>' : ''}
${links.map(([href, label]) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join('\n')}`;
}

// A site whose robots.txt answers as told; every other path is `page`, or a redirect when `redirect` is set.
// `answer` null means it never replies, HANGS_UP that it closes every connection once asked, as baac.or.th does.
// `at` holds what differs at a subdomain, { www: { answer, page } }. `asked` lists every request as subdomain and path.
const HANGS_UP = 'hangs up';
async function site(t, answer, { redirect, page = BAAC_HOME, status = 200, at = {} } = {}) {
  const asked = [];
  const server = http.createServer((req, res) => {
    const subdomain = req.headers.host.match(/^(.+)\.localhost:/)?.[1] ?? '';
    asked.push(`${subdomain}${req.url}`);
    const here = { answer, page, status, ...at[subdomain] };
    if (here.answer === HANGS_UP) return req.socket.end();
    if (req.url !== '/robots.txt') {
      const body = typeof here.page === 'function' ? here.page(req, res) : here.page;
      if (redirect) res.writeHead(302, { location: redirect });
      else res.writeHead(here.status, { 'content-type': 'text/html' });
      return res.end(body);
    }
    if (!here.answer) return;
    res.writeHead(here.answer.status);
    res.end(here.answer.body ?? '');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { origin: `http://127.0.0.1:${server.address().port}`, asked };
}

const homeByName = (origin, subdomain = '') => `${origin.replace('127.0.0.1', `${subdomain}localhost`)}/`;
const allowsHome = async (origin) => robotsAllows(await loadRobots(origin), `${origin}/`);

test('a server error on robots.txt closes the site', async (t) => {
  for (const status of [500, 503]) {
    const { origin } = await site(t, { status, body: 'Service Unavailable' });
    assert.equal(await allowsHome(origin), false, `HTTP ${status}`);
  }
});

test('a robots.txt that never answers closes the site', async (t) => {
  const { origin } = await site(t, null);
  const rules = await loadRobots(origin, 1000);
  assert.equal(rules.unavailable, 'timed out');
  assert.equal(robotsAllows(rules, `${origin}/`), false);
});

test('a site with no robots.txt stays open, and one with rules is read', async (t) => {
  const none = await site(t, { status: 404 });
  assert.equal(await allowsHome(none.origin), true);
  const rules = await site(t, { status: 200, body: 'User-agent: *\nDisallow: /members\n' });
  assert.equal(await allowsHome(rules.origin), true);
  assert.equal(robotsAllows(await loadRobots(rules.origin), `${rules.origin}/members/1`), false);
});

// Issue #115: rmutt.ac.th answered /robots.txt with its security check page as HTTP 200 HTML. That is no answer about the rules.
test('a security check page served as robots.txt closes the site, and an HTML page without a check does not', async (t) => {
  const check = '<!DOCTYPE html><html><head><title>Request unsuccessful. Incapsula incident</title></head><body>Additional security check is required</body></html>';
  const blocked = await site(t, { status: 200, body: check });
  const rules = await loadRobots(blocked.origin);
  assert.equal(robotsAllows(rules, `${blocked.origin}/`), false);
  assert.match(rules.unavailable, /security check/);
  const soft404 = await site(t, { status: 200, body: '<!doctype html><html><body>หน้าแรกของเรา</body></html>' });
  assert.equal(await allowsHome(soft404.origin), true);
});

// Stands in for public DNS over the real protocol: `names` maps a host to its IPv4 address, any other host does not exist.
async function publicDns(t, names) {
  const server = dgram.createSocket('udp4');
  server.on('message', (query, from) => {
    const labels = [];
    let end = 12; // the question follows a 12-byte header
    for (; query[end]; end += query[end] + 1) labels.push(query.toString('latin1', end + 1, end + 1 + query[end]));
    const address = names[labels.join('.')];
    const wantsIpv4 = query.readUInt16BE(end + 1) === 1;
    const record = address && wantsIpv4 ? [0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, ...address.split('.').map(Number)] : [];
    const flags = address ? [0x81, 0x80] : [0x81, 0x83]; // 3 is "no such name"
    const header = [query[0], query[1], ...flags, 0, 1, 0, record.length ? 1 : 0, 0, 0, 0, 0];
    server.send(Buffer.from([...header, ...query.subarray(12, end + 5), ...record]), from.port, from.address);
  });
  await new Promise((done) => server.bind(0, '127.0.0.1', done));
  t.after(() => server.close());
  return `127.0.0.1:${server.address().port}`;
}

// One collector run over one home page, whose host already has `strikes` hard fails and which the seed step found at `sourceAddress`.
async function collect(t, home, { mode = 'new', strikes = 0, dns, sourceAddress, edition, ledger = {} } = {}) {
  const host = new URL(home).hostname;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-robots-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8');
  fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${JSON.stringify({ url: home, host, source: 'crux', sourceAddress })}\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past); // the collector waits out a queue still being written
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'state/captured-hosts.json'), JSON.stringify(ledger));
  fs.writeFileSync(path.join(dir, 'editions.tsv'), edition ? `${host}\thide\t${edition}\n` : '');
  fs.writeFileSync(path.join(dir, 'state/hard-fails.json'), JSON.stringify(strikes ? { [host]: { count: strikes, reasons: [] } } : {}));
  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, MODE: mode, QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'), PUBLIC_DNS: dns,
      CAPTURE_STATE_DIR: path.join(dir, 'state'), SITE_EDITIONS: path.join(dir, 'editions.tsv'), PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0' },
  }).catch((error) => {
    if (error.code !== 1) throw error;
  });
  return {
    outcome: JSON.parse(read('state/last-run.json')).sites[0],
    strikes: JSON.parse(read('state/hard-fails.json'))[host]?.count ?? 0,
    quarantined: read('state/quarantine.txt').split('\n').some((line) => line.startsWith(`${host} `)),
    pagesLoaded: JSON.parse(read('out/results.json')).results.length,
    shots: fs.readdirSync(path.join(dir, 'out/shots')).sort(),
    results: JSON.parse(read('out/results.json')),
    ledger: JSON.parse(read('state/captured-hosts.json'))[host],
  };
}

test('the collector takes no page from such a site and gives it a strike, not a quarantine', async (t) => {
  const { origin, asked } = await site(t, { status: 503 });
  const { outcome, strikes, quarantined } = await collect(t, homeByName(origin));
  assert.equal(outcome.outcome, 'failed');
  assert.match(outcome.reason, /robots\.txt unavailable: HTTP 503/);
  assert.deepEqual(asked, ['/robots.txt', 'th/robots.txt']);
  assert.equal(strikes, 1);
  assert.equal(quarantined, false);
});

test('a name only public DNS finds gives no strike, and no page is loaded', async (t) => {
  const dns = await publicDns(t, { 'filtered.test': '192.0.2.10' });
  const { outcome, strikes, quarantined, pagesLoaded } = await collect(t, 'http://filtered.test/', { strikes: 2, dns });
  assert.equal(outcome.outcome, 'failed');
  assert.equal(strikes, 2);
  assert.equal(quarantined, false);
  assert.equal(pagesLoaded, 0);
});

test('a name public DNS does not find either is quarantined on the third strike', async (t) => {
  const dns = await publicDns(t, {});
  const { strikes, quarantined, pagesLoaded } = await collect(t, 'http://gone.test/', { strikes: 2, dns });
  assert.equal(strikes, 3);
  assert.equal(quarantined, true);
  assert.equal(pagesLoaded, 0);
});

test('no strike when this computer cannot reach public DNS either', async (t) => {
  const { outcome, strikes, quarantined } = await collect(t, 'http://gone.test/', { strikes: 2, dns: '127.0.0.1:9' }); // nothing listens on port 9
  assert.equal(outcome.outcome, 'failed');
  assert.equal(strikes, 2);
  assert.equal(quarantined, false);
});

test('a server that hangs up is quarantined on the third strike while the connection works', async (t) => {
  const { origin } = await site(t, HANGS_UP);
  const dns = await publicDns(t, { localhost: '127.0.0.1' });
  const { outcome, strikes, quarantined } = await collect(t, homeByName(origin), { strikes: 2, dns });
  assert.match(outcome.reason, /UND_ERR_SOCKET/);
  assert.equal(strikes, 3);
  assert.equal(quarantined, true);
});

test('a home page that redirects to a name is judged by that name', async (t) => {
  const dns = await publicDns(t, { localhost: '127.0.0.1', 'filtered.test': '192.0.2.10' });
  const afterRedirectTo = async (target) => {
    const { origin } = await site(t, { status: 404 }, { redirect: target });
    const { strikes, quarantined } = await collect(t, homeByName(origin), { strikes: 2, dns });
    return { strikes, quarantined };
  };
  const [filtered, gone] = await Promise.all([afterRedirectTo('http://filtered.test/'), afterRedirectTo('http://gone.test/')]);
  assert.deepEqual(filtered, { strikes: 2, quarantined: false });
  assert.deepEqual(gone, { strikes: 3, quarantined: true });
});

test('a site that answers only on www is captured from www and gets no strike', async (t) => {
  const { origin } = await site(t, HANGS_UP, { at: { www: { answer: { status: 404 } } } });
  const { outcome, strikes, quarantined } = await collect(t, homeByName(origin), { strikes: 2 });
  assert.equal(outcome.outcome, 'captured', outcome.reason);
  assert.deepEqual(outcome.captured, { home: homeByName(origin, 'www.') });
  assert.equal(outcome.host, 'localhost');
  assert.equal(strikes, 2);
  assert.equal(quarantined, false);
});

test('a site that answers only on www is closed by the robots.txt on www', async (t) => {
  const { origin } = await site(t, HANGS_UP, { at: { www: { answer: { status: 200, body: 'User-agent: *\nDisallow: /\n' } } } });
  const { outcome, pagesLoaded } = await collect(t, homeByName(origin));
  assert.equal(outcome.outcome, 'denied');
  assert.equal(pagesLoaded, 0);
});

test('a site silent on both addresses gets no strike when public DNS finds only its www name', async (t) => {
  const dns = await publicDns(t, { 'www.filtered.test': '192.0.2.10' });
  const { outcome, strikes, quarantined } = await collect(t, 'http://filtered.test/', { strikes: 2, dns });
  assert.equal(outcome.outcome, 'failed');
  assert.equal(strikes, 2);
  assert.equal(quarantined, false);
});

// ---------- the address of a site's Thai pages ----------
const OPEN = { status: 404 }; // no robots.txt
const CLOSED = { status: 200, body: 'User-agent: *\nDisallow: /\n' };

describe('the address of the Thai pages', { concurrency: 4 }, () => {
  test('a site silent on its domain and www is captured from its Thai home page at th.', async (t) => {
    const { origin } = await site(t, HANGS_UP, { at: { th: { answer: OPEN, page: homeOf('th.kex-express.com') } } });
    const { outcome, strikes, quarantined, shots } = await collect(t, homeByName(origin), { strikes: 2 });
    assert.equal(outcome.outcome, 'captured', outcome.reason);
    assert.deepEqual(outcome.captured, { home: homeByName(origin, 'th.') });
    assert.equal(outcome.host, 'localhost');
    assert.deepEqual(shots, ['localhost__home__desktop.jpg', 'localhost__home__mobile.jpg']);
    assert.equal(strikes, 2);
    assert.equal(quarantined, false);
  });

  test('a home page that is not in Thai gives way to the Thai one the seed step found', async (t) => {
    const { origin } = await site(t, OPEN, { page: homeOf('webike.net'), at: { th: { answer: HANGS_UP }, thai: { page: homeOf('thai.webike.net') } } });
    const { outcome, strikes } = await collect(t, homeByName(origin), { sourceAddress: homeByName(origin, 'thai.') });
    assert.equal(outcome.outcome, 'captured', outcome.reason);
    assert.deepEqual(outcome.captured, { home: homeByName(origin, 'thai.') });
    assert.equal(strikes, 0);
  });

  // Intent: a backfill uses the Thai home address saved by the first capture, not another edition.
  test('a backfill stays on the captured Thai address, even when it stops answering', async (t) => {
    const foreign = homeOf('webike.net');
    const at = { th: { page: homeOf('thai.webike.net') }, 'www.th': { page: foreign } };
    const { origin, asked } = await site(t, OPEN, { page: foreign, at });
    const queued = homeByName(origin);
    const thai = homeByName(origin, 'th.');
    const first = await collect(t, queued);
    assert.equal(first.ledger.kinds.home, thai);

    // The recorded home has no more reachable links in this fixture. Requeue it to check the next visit's address.
    const options = { mode: 'backfill', ledger: { localhost: { ...first.ledger, complete: false } } };
    asked.length = 0;
    const backfill = await collect(t, queued, options);
    t.diagnostic(`Backfill started at ${asked.slice(0, 2).join(', ')}`);
    assert.deepEqual(asked.slice(0, 2), ['th/robots.txt', 'th/']);
    assert.ok(asked.every((request) => request.startsWith('th/')), 'only the saved Thai address is asked');
    assert.equal(backfill.results.sites[0].home, thai);
    assert.ok(backfill.results.results.every((page) => page.pageKind !== 'home'), 'backfill does not take the home page again');

    at.th.answer = HANGS_UP;
    asked.length = 0;
    const silent = await collect(t, queued, options);
    t.diagnostic(`Backfill when the Thai address stopped answering: ${asked.join(', ')}`);
    assert.deepEqual(asked, ['th/robots.txt']);
    assert.equal(silent.outcome.outcome, 'failed');
    assert.equal(silent.strikes, 0);
    assert.deepEqual(silent.ledger.kinds, first.ledger.kinds);
  });

  test('a foreign site with no Thai address is not captured', async (t) => {
    const dns = await publicDns(t, { localhost: '127.0.0.1' });
    const { origin } = await site(t, OPEN, { page: homeOf('webike.net'), at: { th: { answer: HANGS_UP } } });
    const { outcome, strikes } = await collect(t, homeByName(origin), { dns });
    assert.equal(outcome.outcome, 'failed');
    assert.match(outcome.reason, /^not-thai: /);
    assert.deepEqual(outcome.captured, {});
    assert.equal(strikes, 1);
  });

  // happytracing.com shows the same Thai page at th. as at its advert's address.
  test('a foreign site found at a numbered advert is not captured, and none of its Thai pages is asked for', async (t) => {
    const advert = '24431605434';
    const translated = { page: homeOf('24431605434.happytracing.com') };
    const { origin, asked } = await site(t, OPEN, { page: homeOf('happytracing.com'), at: { th: translated, [advert]: translated } });
    const { outcome, strikes } = await collect(t, homeByName(origin), { sourceAddress: homeByName(origin, `${advert}.`) });
    assert.equal(outcome.outcome, 'failed');
    assert.match(outcome.reason, /^not-thai: /);
    assert.deepEqual(outcome.captured, {});
    assert.equal(strikes, 1);
    assert.deepEqual(asked.filter((request) => !request.startsWith('/')), []);
  });

  // The first has too few links and no login form on screen; the second has links enough and a login form.
  for (const office of ['moocs.tsu.ac.th', 'itrading.bualuang.co.th']) {
    test(`a site is not captured from a back office such as ${office}`, async (t) => {
      const [subdomain] = office.split('.');
      const { origin } = await site(t, HANGS_UP, { at: { [subdomain]: { answer: OPEN, page: homeOf(office) } } });
      const dns = await publicDns(t, { localhost: '127.0.0.1' });
      const { outcome, strikes } = await collect(t, homeByName(origin), { dns, sourceAddress: homeByName(origin, `${subdomain}.`) });
      assert.equal(outcome.outcome, 'failed');
      assert.deepEqual(outcome.captured, {});
      assert.equal(strikes, 1);
    });
  }

  test('a site that refuses is left alone at every address', async (t) => {
    const { origin, asked } = await site(t, OPEN, { status: 403, at: { th: { status: 200, page: homeOf('th.kex-express.com') } } });
    const { outcome, quarantined } = await collect(t, homeByName(origin));
    assert.equal(outcome.outcome, 'denied');
    assert.equal(quarantined, true);
    assert.deepEqual(asked.filter((request) => request.startsWith('th/')), []);
  });

  test('the robots.txt at the Thai address decides there', async (t) => {
    const dns = await publicDns(t, { localhost: '127.0.0.1' });
    const { origin, asked } = await site(t, HANGS_UP, { at: { th: { answer: CLOSED, page: homeOf('th.kex-express.com') } } });
    const { outcome } = await collect(t, homeByName(origin), { dns });
    assert.equal(outcome.outcome, 'failed');
    assert.deepEqual(asked.filter((request) => request.startsWith('th/')), ['th/robots.txt']);
  });
});

// Intent: THUL-34's answer. A site in data/site-editions.tsv is captured again from its Thai address, and its home page is in
// Thai on both desktop and mobile. www.pizzahut.co.th answers ?lang=th by remembering it in a cookie.
describe('a site with a Thai address in the editions list', { concurrency: 2 }, () => {
  const THAI_HOME = `${BAAC_HOME}<a href="/contact">ติดต่อเรา</a>`;
  const ENGLISH_HOME = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Pizza delivery</title>
<p>${'Order pizza online for delivery or takeaway from the branch nearest to you. '.repeat(5)}</p><a href="/contact">Contact us</a>`;
  // A contact page that lays out like the home page is dropped as the same layout, so it has a form of its own.
  const THAI_CONTACT = `<!doctype html><html lang="th"><meta charset="utf-8"><title>ติดต่อเรา</title><h1>ติดต่อเรา</h1>
<form><label>ชื่อ <input name="name"></label><label>อีเมล <input name="email"></label><label>ข้อความ <textarea name="message"></textarea></label><button>ส่งข้อความ</button></form>
<p>${'ธนาคารยินดีให้บริการท่านทุกวันทำการผ่านสาขาและศูนย์บริการลูกค้า '.repeat(6)}</p>
<table><tr><td>โทรศัพท์</td><td>02-000-0000</td></tr><tr><td>ที่อยู่</td><td>กรุงเทพมหานคร</td></tr></table>
<ul><li>จันทร์ถึงศุกร์</li><li>เวลาทำการ 08.30 - 16.30 น.</li><li>ปิดทำการวันหยุดนักขัตฤกษ์</li></ul>`;
  const remembersThai = (req, res) => {
    if (req.url.includes('lang=th')) res.setHeader('set-cookie', 'lang=th; Path=/');
    if (req.url.startsWith('/contact') && req.headers.cookie?.includes('lang=th')) return THAI_CONTACT;
    return req.url.includes('lang=th') || req.headers.cookie?.includes('lang=th') ? THAI_HOME : ENGLISH_HOME;
  };

  async function recapture(t, page) {
    const { origin, asked } = await site(t, OPEN, { page: ENGLISH_HOME, at: { th: { page } } });
    const home = homeByName(origin);
    const edition = `${homeByName(origin, 'th.')}?lang=th`;
    const old = { capturedOn: '2026-12-03', out: 'x', runId: 'x', kinds: { home, about: `${home}about` }, complete: false };
    return { ...await collect(t, home, { edition, ledger: { localhost: old } }), asked, address: edition, old };
  }

  test('is captured again from that address, inner pages in the language it remembers', async (t) => {
    const { outcome, results, ledger, address, asked } = await recapture(t, remembersThai);
    assert.equal(outcome.outcome, 'captured');
    assert.deepEqual(asked.filter((request) => !request.startsWith('th/')), [], 'the old address is not asked');
    assert.deepEqual(results.results.filter((r) => r.pageKind !== 'not-found').map((r) => [r.pageKind, r.viewport, r.edition, r.thaiRatio > 0.5]).sort(),
      [['contact', 'desktop'], ['contact', 'mobile'], ['home', 'desktop'], ['home', 'mobile']].map((page) => [...page, address, true]));
    assert.equal(ledger.edition, address);
    assert.deepEqual(Object.keys(ledger.kinds).sort(), ['contact', 'home'], 'the old pages are forgotten');
  });

  test('is not taken when its mobile home page is not in Thai', async (t) => {
    const { outcome, results, ledger, old, strikes } = await recapture(t, (req) => (req.headers['user-agent'].includes('iPhone') ? ENGLISH_HOME : THAI_HOME));
    assert.equal(outcome.outcome, 'failed');
    assert.match(outcome.reason, /not captured in Thai at both sizes/);
    assert.equal(results.sites[0].hardFail, true, 'ingest drops the whole site');
    assert.deepEqual(ledger, old);
    assert.equal(strikes, 1);
  });
});

// The shares of Thai letters were read by the collector. patana.ac.th is an international school in Bangkok, and a fifth of
// mybynt.com is in Thai.
test('only a site outside .th has to open in Thai', () => {
  const read = (host) => ({ thaiRatio: REAL_PAGES[host].thaiRatio });
  assert.equal(isThaiSite('patana.ac.th', read('patana.ac.th')), true);
  assert.equal(isThaiSite('mybynt.com', { thaiRatio: 0.21 }), true);
  assert.equal(isThaiSite('my-best.com', read('my-best.com')), false);
  assert.equal(isThaiSite('happytracing.com', read('happytracing.com')), false);
});
