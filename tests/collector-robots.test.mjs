// A robots.txt the collector cannot read (5xx, no answer) closes the site. It used to open the whole site.
// Intent: the approved plan for keeping banned and refusing sites out. No browser page is loaded from a closed site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadRobots, robotsAllows } from '../collector/page-capture.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// A site whose robots.txt answers as told; every other path is a page. `answer` null means it never replies.
async function site(t, answer) {
  const paths = [];
  const server = http.createServer((req, res) => {
    paths.push(req.url);
    if (req.url !== '/robots.txt') return res.end('<title>home</title>');
    if (!answer) return;
    res.writeHead(answer.status);
    res.end(answer.body ?? '');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { origin: `http://127.0.0.1:${server.address().port}`, paths };
}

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

test('the collector takes no page from such a site and gives it a strike, not a quarantine', async (t) => {
  const { origin, paths } = await site(t, { status: 503 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-robots-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'queue.jsonl'), `${origin}/\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(path.join(dir, 'queue.jsonl'), past, past); // the collector waits out a queue still being written
  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, MODE: 'new', QUEUE_FILE: path.join(dir, 'queue.jsonl'), CAPTURE_OUT: path.join(dir, 'out'),
      CAPTURE_STATE_DIR: path.join(dir, 'state'), PLAYWRIGHT_DIR: REPO, BLOCKLIST: path.join(REPO, 'data/blocklist.txt'), QUARANTINE: '', MIN_FREE_GB: '0' },
  }).catch((error) => error); // a run that captured nothing exits 1
  const run = JSON.parse(fs.readFileSync(path.join(dir, 'state/last-run.json'), 'utf8'));
  assert.equal(run.sites[0].outcome, 'failed');
  assert.match(run.sites[0].reason, /robots\.txt unavailable: HTTP 503/);
  assert.deepEqual(paths, ['/robots.txt']);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'state/quarantine.txt'), 'utf8'), /127\.0\.0\.1/);
});
