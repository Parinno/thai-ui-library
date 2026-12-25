// Adult, gambling and piracy sites stay out of the public library. Intent: the approved plan to check each
// capture's name and page text before any Screen is cut, catching every listed site without cutting a normal one.
// fixtures/home-readings.json holds home pages as the collector read them (page text cut to the telling lines).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { assignCategory, excludedReason } from '../src/category-rules.mjs';
import { usableShots } from '../src/capture-ingest.mjs';
import './support/fast-collector.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readings = JSON.parse(fs.readFileSync(path.join(REPO, 'tests/fixtures/home-readings.json'), 'utf8'));
const reading = (domain) => [...readings.excluded, ...readings.kept].find((entry) => entry.domain === domain);

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exclusion-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('every listed adult, gambling and piracy home page is excluded', () => {
  assert.equal(readings.excluded.length, 53);
  assert.deepEqual(readings.excluded.filter((entry) => !excludedReason(entry)).map((entry) => entry.domain), []);
});

test('no normal home page on the public site is excluded', () => {
  assert.equal(readings.kept.length, 225);
  assert.deepEqual(readings.kept.map((entry) => [entry.domain, excludedReason(entry)]).filter(([, why]) => why), []);
});

test('the seed list drops a site the capture check would drop', () => {
  assert.equal(assignCategory(reading('ltchampp.com')), 'excluded');
});

// Two Versions of one capture folder: a lottery operator whose name gives nothing away, and a crypto exchange.
function captureFolder(t, site = {}) {
  const dir = scratch(t);
  fs.mkdirSync(path.join(dir, 'shots'));
  const results = ['ltchampp.com', 'bitkub.com'].flatMap((domain) => ['home', 'about'].map((pageKind) => {
    fs.writeFileSync(path.join(dir, 'shots', `${domain}__${pageKind}__desktop.jpg`), 'shot');
    return { site: domain, pageKind, viewport: 'desktop', status: 200, textLen: 900, shot: 'ok', url: `https://${domain}/` };
  }));
  const sites = ['ltchampp.com', 'bitkub.com'].map((domain) => ({ site: domain, homeReading: reading(domain), ...site }));
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ sites, results }));
  return dir;
}

test('no page of an excluded site is picked for cutting', (t) => {
  const { shots, skipped } = usableShots(captureFolder(t));
  assert.deepEqual([...new Set(shots.map((shot) => shot.record.site))], ['bitkub.com']);
  assert.deepEqual(skipped.map((s) => s.file).sort(), ['ltchampp.com__about__desktop.jpg', 'ltchampp.com__home__desktop.jpg']);
  assert.ok(skipped.every((s) => s.reason.startsWith('excluded: ')));
});

test('a category override decides instead of the rule, either way', (t) => {
  const { shots } = usableShots(captureFolder(t), { overrides: { 'ltchampp.com': 'Other', 'bitkub.com': 'excluded' } });
  assert.deepEqual([...new Set(shots.map((shot) => shot.record.site))], ['ltchampp.com']);
});

test('a backfill, which captures no home page, still judges the site by its home page', async (t) => {
  const { title, description } = reading('ltchampp.com');
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (req.url === '/robots.txt') { res.writeHead(404); return res.end(); }
    if (req.url === '/') {
      return res.end(`<title>${title}</title><meta name="description" content="${description}"><a href="/about">เกี่ยวกับเรา</a><p>${'ยินดีต้อนรับ '.repeat(40)}</p>`);
    }
    res.end(`<title>เกี่ยวกับเรา</title><p>${'ติดต่อทีมงานของเรา '.repeat(40)}</p>`);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const home = `http://127.0.0.1:${server.address().port}/`;
  const dir = scratch(t);
  fs.mkdirSync(path.join(dir, 'state'));
  fs.writeFileSync(path.join(dir, 'state/captured-hosts.json'), JSON.stringify({ '127.0.0.1': { capturedOn: '2026-11-01', kinds: { home }, complete: false } }));
  fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${home}\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past); // the collector waits out a queue still being written

  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, MODE: 'backfill', QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'),
      CAPTURE_STATE_DIR: path.join(dir, 'state'), PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0', SITE_EDITIONS: '/dev/null' },
  });

  const { shots, skipped } = usableShots(path.join(dir, 'out'));
  assert.deepEqual(shots, []);
  assert.deepEqual(skipped.map((s) => s.reason), Array(2).fill('excluded: page prices lottery bets'));
});
