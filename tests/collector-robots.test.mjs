// A robots.txt the collector cannot read (5xx, no answer) closes the site. It used to open the whole site.
// Intent: the approved plan for keeping banned and refusing sites out. No browser page is loaded from a closed site.
// Intent of the strike tests: issue #80. goal.com and 168sky.shop got strikes because the collecting computer's DNS did
// not know them, though public DNS did. The names below end in .test, which no DNS server knows.
// Intent of the www tests: baac.or.th hangs up on every request and www.baac.or.th is the bank's site, but the queue holds
// only the domain, so the bank was on its way into quarantine. This computer answers for localhost and www.localhost alike.
import { test } from 'node:test';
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

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Read from www.baac.or.th on 2026-12-20. A page with under 200 characters counts as blocked.
const BAAC_HOME = `<!doctype html><html lang="th"><meta charset="utf-8"><title>ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร</title>
<h1>ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร</h1>
<p>ธ.ก.ส. ให้บริการสินเชื่อและผลิตภัณฑ์ทางการเงินเพื่อภาคเกษตรกรรม พัฒนาคุณภาพชีวิตและเสริมสร้างความเข้มแข็งให้แก่เกษตรกรไทย</p>
<p>ลูกค้าบุคคล ลูกค้าธุรกิจ ลูกค้าสหกรณ์ / กลุ่ม / องค์กร เกี่ยวกับ ธ.ก.ส. คลังความรู้ ติดต่อ</p>
<p>อัตราดอกเบี้ยเงินกู้ อัตราค่าบริการและค่าธรรมเนียม เอกสารข้อมูลสำคัญของผลิตภัณฑ์ (Sales Sheet) คำถามที่พบบ่อย</p>`;

// A site whose robots.txt answers as told; every other path is a page, or a redirect when `redirect` is set.
// `answer` null means it never replies, HANGS_UP that it closes every connection once asked, as baac.or.th does.
// `www` is the answer at www. of the same host.
const HANGS_UP = 'hangs up';
async function site(t, answer, { redirect, www = answer } = {}) {
  const paths = [];
  const server = http.createServer((req, res) => {
    paths.push(req.url);
    const answerHere = req.headers.host.startsWith('www.') ? www : answer;
    if (answerHere === HANGS_UP) return req.socket.end();
    if (req.url !== '/robots.txt') {
      if (redirect) res.writeHead(302, { location: redirect });
      return res.end(BAAC_HOME);
    }
    if (!answerHere) return;
    res.writeHead(answerHere.status);
    res.end(answerHere.body ?? '');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { origin: `http://127.0.0.1:${server.address().port}`, paths };
}

const homeByName = (origin) => `${origin.replace('127.0.0.1', 'localhost')}/`;
const allowsHome = async (origin) => robotsAllows(await loadRobots(origin), `${origin}/`);

test('a server error on robots.txt closes the site', async (t) => {
  for (const status of [500, 503]) {
    const { origin } = await site(t, { status, body: 'Service Unavailable' });
    assert.equal(await allowsHome(origin), false, `HTTP ${status}`);
  }
});

test('a robots.txt that never answers closes the site', async (t) => {
  const { origin } = await site(t, null);
  assert.equal(await allowsHome(origin), false);
});

test('a site with no robots.txt stays open, and one with rules is read', async (t) => {
  const none = await site(t, { status: 404 });
  assert.equal(await allowsHome(none.origin), true);
  const rules = await site(t, { status: 200, body: 'User-agent: *\nDisallow: /members\n' });
  assert.equal(await allowsHome(rules.origin), true);
  assert.equal(robotsAllows(await loadRobots(rules.origin), `${rules.origin}/members/1`), false);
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

// One new-sites run over one home page, whose host already has `strikes` hard fails.
async function collect(t, home, { strikes = 0, dns } = {}) {
  const host = new URL(home).hostname;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-robots-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8');
  fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${home}\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past); // the collector waits out a queue still being written
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'state/hard-fails.json'), JSON.stringify(strikes ? { [host]: { count: strikes, reasons: [] } } : {}));
  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, MODE: 'new', QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'), PUBLIC_DNS: dns,
      CAPTURE_STATE_DIR: path.join(dir, 'state'), PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0' },
  }).catch((error) => error); // a run that captured nothing exits 1
  return {
    outcome: JSON.parse(read('state/last-run.json')).sites[0],
    strikes: JSON.parse(read('state/hard-fails.json'))[host]?.count ?? 0,
    quarantined: read('state/quarantine.txt').split('\n').some((line) => line.startsWith(`${host} `)),
    pagesLoaded: JSON.parse(read('out/results.json')).results.length,
  };
}

test('the collector takes no page from such a site and gives it a strike, not a quarantine', async (t) => {
  const { origin, paths } = await site(t, { status: 503 });
  const { outcome, strikes, quarantined } = await collect(t, homeByName(origin));
  assert.equal(outcome.outcome, 'failed');
  assert.match(outcome.reason, /robots\.txt unavailable: HTTP 503/);
  assert.deepEqual(paths, ['/robots.txt']);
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
  const { origin } = await site(t, HANGS_UP, { www: { status: 404 } });
  const { outcome, strikes, quarantined } = await collect(t, homeByName(origin), { strikes: 2 });
  assert.equal(outcome.outcome, 'captured', outcome.reason);
  assert.deepEqual(outcome.captured, { home: homeByName(origin).replace('//', '//www.') });
  assert.equal(outcome.host, 'localhost');
  assert.equal(strikes, 2);
  assert.equal(quarantined, false);
});

test('a site that answers only on www is closed by the robots.txt on www', async (t) => {
  const { origin } = await site(t, HANGS_UP, { www: { status: 200, body: 'User-agent: *\nDisallow: /\n' } });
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
