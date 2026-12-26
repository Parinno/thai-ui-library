// Captures a run could not publish. Intent: issue #106 — a refused publish must not throw them away; the next run that
// can publish publishes them first, never twice, never over newer entries, and inside the free artifact storage.
// Also what one run hands the next through the saved state: the library a deepening run publishes after one without it.
// The run is the real one, with a real collector and data service. Stand-ins: the bucket, GitHub, the site and `docker`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { KEPT_ARTIFACT_LIMIT_BYTES, keptFits, keptName, newestKept, rejectedName } from '../src/kept-captures.mjs';
import { freshTestStore } from './support/test-store.mjs';
import { BLANK_PATH, ERROR_PATH, startThaiSites } from './support/thai-sites.mjs';
import { PUBLISHED_BY } from '../src/library-publish.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const canBlur = Boolean(process.env.PUBLISHER_PYTHON);
const canDump = Boolean(process.env.PG_CONTAINER);
const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
const HOME = `<!doctype html><html lang="th"><meta charset="utf-8"><title>ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร</title>
<h1>ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร</h1>
<p>ธ.ก.ส. ให้บริการสินเชื่อและผลิตภัณฑ์ทางการเงินเพื่อภาคเกษตรกรรม พัฒนาคุณภาพชีวิตและเสริมสร้างความเข้มแข็งให้แก่เกษตรกรไทย</p>
<p>ลูกค้าบุคคล ลูกค้าธุรกิจ ลูกค้าสหกรณ์ / กลุ่ม / องค์กร เกี่ยวกับ ธ.ก.ส. คลังความรู้ ติดต่อ</p>
<p>อัตราดอกเบี้ยเงินกู้ อัตราค่าบริการและค่าธรรมเนียม เอกสารข้อมูลสำคัญของผลิตภัณฑ์ (Sales Sheet) คำถามที่พบบ่อย</p>`;

// The run's `docker exec -i <container> pg_dump|pg_restore … -d thai_ui …`, sent to the test's own database (STAND_IN_DATABASE)
// in the real Postgres container. Anything else is refused, so the database named thai_ui is never reached.
const REAL_DOCKER = (docker, container) => `import { spawnSync } from 'node:child_process';
const [exec, , , tool, ...args] = process.argv.slice(2);
const at = args.indexOf('-d');
const target = process.env.STAND_IN_DATABASE;
if (exec !== 'exec' || !['pg_dump', 'pg_restore'].includes(tool) || at < 0 || args[at + 1] !== 'thai_ui' || !target || target === 'thai_ui') {
  console.error('docker stand-in refused:', process.argv.slice(2).join(' '));
  process.exit(2);
}
args[at + 1] = target;
const { status } = spawnSync(${JSON.stringify(docker)}, ['exec', '-i', ${JSON.stringify(container)}, tool, ...args], { stdio: 'inherit' });
process.exit(status ?? 1);
`;

async function listen(t, answer) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => answer(req, res, Buffer.concat(chunks)));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return server.address().port;
}

// What the handover saves for a library with nothing in it: a dump of a database with the schema and no rows.
async function dumpOfEmptyLibrary(bin) {
  const store = await freshTestStore();
  try {
    return execFileSync(path.join(bin, 'docker'), ['exec', '-i', 'stand-in', 'pg_dump', '-U', 'thai_ui', '-d', 'thai_ui', '--format=custom', '--no-owner'], {
      env: { ...process.env, STAND_IN_DATABASE: store.name }, maxBuffer: 64 * 1024 * 1024,
    });
  } finally {
    await store.close();
  }
}

// A bucket, GitHub and one Thai site. `capAfterVisit`: reads of objects are refused once the site has been visited, as
// a daily cap that runs out part-way through a run does; listing still answers.
// home: the home page the queue lists instead of the one-page site's. database 'real': the run's own pg_dump and pg_restore
// reach the test's database in the real Postgres container (PG_CONTAINER), so the next run starts from what this one saved.
async function world(t, { home, database = 'stand-in' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const it = { dir, objects: new Map(), artifacts: [], zips: new Map(), downloads: 0, visits: 0, capAfterVisit: false, reads: new Map(), sent: new Map() };

  const sitePort = await listen(t, (req, res) => {
    if (req.url === '/robots.txt') { res.writeHead(404); return res.end(); }
    // only a browser loading the page: the data service also asks a published site for its icon
    if (req.headers['sec-fetch-mode'] === 'navigate') it.visits++;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(HOME);
  });

  const xml = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/xml' }); res.end(body); };
  const answer = (req, res, body) => {
    const url = new URL(req.url, 'http://stand-in');
    if (url.pathname.startsWith('/repos/')) {
      const download = /\/artifacts\/(\d+)\/zip$/.exec(url.pathname);
      if (download) { it.downloads++; res.writeHead(200); return res.end(it.zips.get(Number(download[1]))); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ total_count: it.artifacts.length, artifacts: it.artifacts }));
    }
    const listing = url.searchParams.has('versions') ? 'Version' : url.searchParams.has('list-type') ? 'Contents' : null;
    if (listing) {
      const prefix = url.searchParams.get('prefix') ?? '';
      const entries = [...it.objects].filter(([key]) => key.startsWith(prefix))
        .map(([key, bytes]) => `<${listing}><Key>${key}</Key><VersionId>1</VersionId><ETag>"${md5(bytes)}"</ETag><Size>${bytes.length}</Size></${listing}>`);
      const root = listing === 'Version' ? 'ListVersionsResult' : 'ListBucketResult';
      return xml(res, 200, `<${root}>${entries.join('')}<IsTruncated>false</IsTruncated></${root}>`);
    }
    const key = decodeURIComponent(url.pathname.slice('/b/'.length));
    if (req.method === 'PUT') { it.objects.set(key, body); res.writeHead(200, { ETag: `"${md5(body)}"` }); return res.end(); }
    if (it.capAfterVisit && it.visits) return xml(res, 403, '<Error><Code>AccessDenied</Code><Message>Transaction (Class B) cap exceeded</Message></Error>');
    const bytes = it.objects.get(key);
    if (req.method === 'GET') {
      it.reads.set(key, (it.reads.get(key) ?? 0) + 1);
      if (bytes) it.sent.set(key, (it.sent.get(key) ?? 0) + bytes.length);
    }
    if (!bytes) return xml(res, 404, '<Error><Code>NoSuchKey</Code></Error>');
    res.writeHead(200, { ETag: `"${md5(bytes)}"`, 'Content-Length': bytes.length });
    res.end(req.method === 'GET' ? bytes : undefined);
  };
  const port = await listen(t, answer);

  // pg_dump and pg_restore run through `docker exec`. With the stand-in database the dump's content is not what the test is about.
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  if (database === 'real') {
    const docker = execFileSync('sh', ['-c', 'command -v docker'], { encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(dir, 'docker.mjs'), REAL_DOCKER(docker, process.env.PG_CONTAINER));
    fs.writeFileSync(path.join(bin, 'docker'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(dir, 'docker.mjs')}" "$@"\n`, { mode: 0o755 });
  } else {
    fs.writeFileSync(path.join(bin, 'docker'), '#!/bin/sh\ncase "$*" in *pg_dump*) echo dump ;; *) cat >/dev/null ;; esac\n', { mode: 0o755 });
  }

  // the state the handover left: an empty library and a queue of the one site
  const state = path.join(dir, 'first-state');
  fs.mkdirSync(path.join(state, 'state'), { recursive: true });
  fs.mkdirSync(path.join(state, 'seed'));
  const queue = path.join(state, 'seed/queue.jsonl');
  fs.writeFileSync(queue, `${home ?? `http://localhost:${sitePort}/`}\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(queue, past, past); // the collector waits out a queue still being written
  execFileSync('tar', ['-czf', path.join(dir, 'files.tar.gz'), '-C', state, 'seed/queue.jsonl', 'state']);
  const library = Buffer.from('{"sample":false,"sampleNote":null,"products":[],"flavors":[],"screens":[]}');
  const put = (key, value) => it.objects.set(key, Buffer.from(value));
  put('published/library.json', library);
  put('published/writer.json', '{"writer":"workflow"}');
  put('state/pointer.json', JSON.stringify({ set: 's1', libraryMd5: md5(library), publishedAt: '2026-01-01T00:00:00Z', seedRefreshedAt: new Date().toISOString() }));
  put('state/sets/s1/files.tar.gz', fs.readFileSync(path.join(dir, 'files.tar.gz')));
  put('state/sets/s1/database.dump', database === 'real' ? await dumpOfEmptyLibrary(bin) : 'dump');

  let runs = 0;
  it.json = (key) => JSON.parse(it.objects.get(key).toString('utf8'));
  // One run of the workflow, on a runner of its own.
  it.run = async (extra = {}) => {
    // the workflow's Postgres is empty until the run restores the saved dump into it
    const store = await freshTestStore({ schema: database !== 'real' });
    const runner = path.join(dir, `runner-${++runs}`);
    fs.mkdirSync(runner);
    const keep = path.join(runner, 'kept');
    const output = path.join(runner, 'output');
    fs.writeFileSync(output, '');
    try {
      const result = await promisify(execFile)(process.execPath, [path.join(REPO, 'scripts/cloud-run.mjs'), 'run'], {
        maxBuffer: 64 * 1024 * 1024,
        env: {
          PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: process.env.HOME,
          PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH ?? '',
          GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/main', GITHUB_API_URL: `http://127.0.0.1:${port}`, GITHUB_REPOSITORY: 'owner/repo',
          B2_BUCKET: 'b', B2_ENDPOINT: `http://127.0.0.1:${port}`, B2_REGION: 'r', B2_KEY_ID: 'id', B2_APPLICATION_KEY: 'key',
          PG_CONTAINER: 'stand-in', DATABASE_URL: store.databaseUrl, STAND_IN_DATABASE: store.name, PUBLISHER_PYTHON: process.env.PUBLISHER_PYTHON,
          CLOUD_WORK: runner, CLOUD_KEEP: keep, GITHUB_OUTPUT: output, CAPTURE_LIMIT: '1', SITE_EDITIONS: '/dev/null', ...extra,
        },
      }).then(({ stdout, stderr }) => ({ failed: false, stdout, stderr }), (error) => ({ failed: true, stdout: error.stdout, stderr: error.stderr }));
      return { ...result, keptFile: path.join(keep, 'kept-captures.tar.gz'), markFile: path.join(keep, 'rejected.txt'), output: fs.readFileSync(output, 'utf8') };
    } finally {
      await store.close();
    }
  };
  // What actions/upload-artifact does with a file, under the name the run's output gives it.
  it.upload = (run, key, file) => {
    const name = new RegExp(`^${key}=(.+)$`, 'm').exec(run.output)[1];
    const id = it.artifacts.length + 1;
    const zip = path.join(dir, `artifact-${id}.zip`);
    execFileSync('zip', ['-qj', zip, file]);
    it.zips.set(id, fs.readFileSync(zip));
    it.artifacts.push({ id, name, expired: false, size_in_bytes: it.zips.get(id).length, created_at: `2026-01-02T00:00:0${id}Z`,
      workflow_run: { head_branch: 'main', repository_id: 1, head_repository_id: 1 } });
  };
  return it;
}

test('captures a refused publish keeps are published by the next run, once, without capturing the site again', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) to run the real image step' }, async (t) => {
  const it = await world(t);
  const before = it.json('state/pointer.json');

  it.capAfterVisit = true;
  // a re-run, whose first attempt may already hold a name in the same run
  const refused = await it.run({ GITHUB_RUN_ATTEMPT: '2' });
  assert.equal(refused.failed, true);
  assert.match(refused.stderr, /cap exceeded/);
  assert.match(refused.output, /^kept=kept-captures-s1\.2$/m);
  assert.deepEqual(it.json('state/pointer.json'), before);
  assert.deepEqual(it.json('published/library.json').products, []);
  const visits = it.visits;
  assert.ok(visits);

  it.capAfterVisit = false;
  it.upload(refused, 'kept', refused.keptFile);
  const next = await it.run();
  assert.equal(next.failed, false, next.stderr);
  assert.equal(it.visits, visits);
  const library = it.json('published/library.json');
  assert.deepEqual(library.products.map((product) => product.domain ?? product.id), ['localhost']);
  assert.ok(library.screens.length);
  const after = it.json('state/pointer.json');
  assert.notEqual(after.set, before.set);
  assert.ok(Date.parse(after.publishedAt) > Date.parse(before.publishedAt), 'the 18-hour rule counts this publish');

  // the artifact is still there, but what it was made from is no longer the newest state: it is not even asked for
  const downloads = it.downloads;
  const later = await it.run();
  assert.equal(later.failed, false, later.stderr);
  assert.equal(it.downloads, downloads);
  assert.equal(it.json('published/library.json').screens.length, library.screens.length);
});

// Intent: issue #84, Backblaze's daily download cap: the live library.json, the largest object, is read once a run.
test('a run downloads the live library from the bucket once', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) to run the real image step' }, async (t) => {
  const it = await world(t);
  const before = md5(it.objects.get('published/library.json'));
  const result = await it.run();
  // the run must get as far as publishing a new entry: a run that fails after its first read proves nothing about the second
  assert.equal(result.failed, false, result.stderr);
  assert.notEqual(md5(it.objects.get('published/library.json')), before, 'no new library was published');
  assert.equal(it.reads.get('published/library.json'), 1, result.stderr);
});

// Intent: issue #84 and the review of THUL-16, "download totals": the run's own line says what the bucket really sent, in total and per key.
test('the downloaded line matches the bytes the bucket sent, in total and for each key', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) to run the real image step' }, async (t) => {
  const it = await world(t);
  const result = await it.run();
  assert.equal(result.failed, false, result.stderr);
  const line = `${result.stdout}\n${result.stderr}`.split('\n').find((text) => /downloaded [\d.]+ MiB from the bucket/.test(text));
  assert.ok(line, 'the run did not say what it downloaded');
  const MIB = 1024 ** 2;
  const total = [...it.sent.values()].reduce((sum, bytes) => sum + bytes, 0);
  assert.equal(Number(line.match(/downloaded ([\d.]+) MiB/)[1]), +(total / MIB).toFixed(2));
  // every key the bucket sent is in the line with its own size, and the line holds no other
  const listed = new Map([...line.matchAll(/([\w./-]+) ([\d.]+)(?:,| \(MiB\))/g)].map(([, key, mib]) => [key, Number(mib)]));
  assert.deepEqual([...listed.keys()].sort(), [...it.sent.keys()].sort());
  for (const [key, mib] of listed) assert.equal(mib, +(it.sent.get(key) / MIB).toFixed(2), `${key} in the line is not what the bucket sent`);
});

// Intent: the review of THUL-16, "merging is not permission": the live path ends in a saved state both ways; the collector's own tests show what DEEPEN changes.
test('a live run with CAPTURE_DEEPEN off writes no day marker and with it on writes one', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) to run the real image step' }, async (t) => {
  const it = await world(t);
  const libraryBefore = md5(it.objects.get('published/library.json'));
  const off = await it.run();
  assert.equal(off.failed, false, off.stderr);
  // the old path: no day marker is written and the library is still published
  assert.equal(it.objects.has('state/capture-day.json'), false, 'the day marker was written without consent');
  const libraryOff = md5(it.objects.get('published/library.json'));
  assert.notEqual(libraryOff, libraryBefore, 'the run did not change the library');
  const on = await it.run({ CAPTURE_DEEPEN: 'on', FORCE: '1' });
  assert.equal(on.failed, false, on.stderr);
  const marker = it.json('state/capture-day.json');
  assert.match(marker.day, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(marker.minutes > 0 && marker.minutes <= 36);
});

// Intent: the review of adding pages to sites already held asked for this before the first live run with CAPTURE_DEEPEN on.
// A deepening run after a run without it, the two sharing one database through the saved dump, keeps every page the first
// published with its id and Versions, adds the pages left, keeps the designed 404 as "404 Not Found", and publishes no blank
// or error page.
test('a deepening run after a run without it keeps every published page and Version, adds the rest, and keeps the designed 404 but no blank or error page', {
  skip: !(canBlur && canDump) && 'set PUBLISHER_PYTHON (pillow) and PG_CONTAINER (the Postgres container, such as thai-ui-library-db-1) to run the real image step and dump',
  timeout: 900_000,
}, async (t) => {
  const site = await startThaiSites(t, { count: 13, badPages: true });
  const it = await world(t, { home: `${site.origin('bank')}/`, database: 'real' });
  const fast = { COLLECTOR_PAUSE_SCALE: '0' };
  const pathOf = (screen) => new URL(screen.pageUrl).pathname;
  const pagesOf = (library) => new Set(library.screens.map(pathOf));
  // every page of the site a visit may keep: the blank and error pages are not among them
  const keepable = ['/', '/this-page-does-not-exist', ...site.pages.map((page) => page.path)].sort();

  // as the live run is today
  const first = await it.run(fast);
  assert.equal(first.failed, false, first.stderr);
  const before = it.json('published/library.json');
  assert.ok(pagesOf(before).size < keepable.length, 'the first run left no page for the deepening run to add');
  const askedBefore = site.asked.length;

  const second = await it.run({ ...fast, CAPTURE_DEEPEN: 'on' });
  assert.equal(second.failed, false, second.stderr);
  const after = it.json('published/library.json');
  const asked = site.asked.slice(askedBefore).map((request) => request.path);

  const now = new Map(after.screens.map((screen) => [screen.id, screen]));
  for (const screen of before.screens) assert.deepEqual(now.get(screen.id), screen, `${screen.id} is not as the first run published it`);
  assert.deepEqual(asked.filter((page) => page !== '/' && pagesOf(before).has(page)), [], 'the deepening run opened a page the library already had');

  const notFound = after.screens.filter((screen) => screen.pageTitle === '404 Not Found');
  assert.deepEqual([...new Set(notFound.map(pathOf))], ['/this-page-does-not-exist']);
  assert.deepEqual([...new Set(notFound.map((screen) => screen.viewport))].sort(), ['desktop', 'mobile']);

  assert.deepEqual([BLANK_PATH, ERROR_PATH].filter((page) => pagesOf(after).has(page)), [], 'a blank or error page was published');
  for (const page of [BLANK_PATH, ERROR_PATH]) assert.ok(asked.includes(page), `the deepening run did not open ${page}`);
  assert.deepEqual([...pagesOf(after)].sort(), keepable, 'the library is not every page a visit may keep');
});

test('captures are not kept once artifacts would pass the free storage', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) to run the real image step' }, async (t) => {
  const it = await world(t);
  it.capAfterVisit = true;
  it.artifacts = [{ id: 9, name: 'check', expired: false, size_in_bytes: KEPT_ARTIFACT_LIMIT_BYTES, created_at: '2026-01-02T00:00:00Z' }];
  const result = await it.run();
  assert.equal(result.failed, true);
  assert.match(result.stdout, /were not kept/);
  assert.doesNotMatch(result.output, /^kept=/m);
  assert.equal(fs.existsSync(result.keptFile), false);
});

// Issue #106: kept captures that can never be published must not stop every later run until they expire.
test('captures refused for good are marked, and a later run captures again', { skip: !canBlur && 'set PUBLISHER_PYTHON (pillow) to run the real image step' }, async (t) => {
  const it = await world(t);
  it.capAfterVisit = true;
  const refused = await it.run();
  it.capAfterVisit = false;
  it.upload(refused, 'kept', refused.keptFile);
  // the live library now lists a screen the kept database does not have, so publishing from it would lose it
  const live = { sample: false, sampleNote: null, flavors: [], products: [{ id: 'gone.invalid', domain: 'gone.invalid' }],
    screens: [{ id: 'gone', productId: 'gone.invalid', pageUrl: 'https://gone.invalid/', publishedBy: PUBLISHED_BY, versions: [{ id: 'gone@1' }] }] };
  const bytes = Buffer.from(JSON.stringify(live));
  it.objects.set('published/library.json', bytes);
  it.objects.set('state/pointer.json', Buffer.from(JSON.stringify({ ...it.json('state/pointer.json'), libraryMd5: md5(bytes) })));

  // artifacts that hold the whole live share leave no free room for a mark
  it.artifacts.push({ id: 9, name: 'check', expired: false, size_in_bytes: 300 * 1024 ** 2, created_at: '2026-01-02T00:00:00Z' });
  const full = await it.run();
  assert.match(full.stderr, /would disappear/);
  assert.match(full.stdout, /no free artifact storage is left to mark them/);
  assert.doesNotMatch(full.output, /^rejected=/m);
  it.artifacts.pop();

  const replay = await it.run();
  assert.equal(replay.failed, true);
  assert.match(replay.stderr, /would disappear/);
  assert.match(replay.output, /^rejected=kept-rejected-1$/m);
  it.upload(replay, 'rejected', replay.markFile);

  const visits = it.visits;
  const downloads = it.downloads;
  const after = await it.run();
  assert.equal(it.downloads, downloads);
  assert.ok(it.visits > visits, after.stderr);
});

// Issue #106: nothing is charged. Of 400 MB of artifacts a trial has 100, and on each side the captures leave 1 MB for
// marks. A live and a trial run are admitted against the same listing when they overlap.
test('a live and a trial run admitted at once cannot together pass the limit', () => {
  const MB = 1024 ** 2;
  const held = (name, size) => ({ name, expired: false, size_in_bytes: size });
  // GitHub counts the zip it wraps around a file, so a file that exactly fills the room is too big
  for (const [root, room] of [['', 299 * MB], ['trial/', 99 * MB]]) {
    assert.equal(keptFits([], room, root), false);
    assert.equal(keptFits([], room - 4096, root), true);
  }
  assert.equal(keptFits([held('check', 300 * MB + 1)], 99 * MB - 4096, 'trial/'), false, 'the two sides share one limit');

  // each side's captures fill their part, and marks of both are already there
  const marks = [held(rejectedName('', 1), 200), held(rejectedName('trial/', 2), 200)];
  const full = [held(keptName('', 's1'), 299 * MB - 4096), held(keptName('trial/', 's1'), 99 * MB - 4096), ...marks];
  for (const root of ['', 'trial/']) {
    assert.equal(keptFits(full, 100, root, 0), true, 'a mark still fits');
    assert.equal(keptFits(full, MB, root, 0), false, 'but nothing past its own part');
  }
  assert.equal(keptFits([held('check', 300 * MB - 100)], 100, '', 0), false, 'no mark past the limit');
  assert.equal(keptFits([held(rejectedName('trial/', 2), 100 * MB)], 299 * MB - 4096, ''), true, 'a trial\'s marks do not take the live part');
});

test('only an unexpired artifact of this branch of this repository is taken, the newest first', () => {
  const artifact = (id, changes = {}) => ({ id, name: 'kept-captures', expired: false, created_at: `2026-01-0${id}T00:00:00Z`,
    workflow_run: { head_branch: 'main', repository_id: 1, head_repository_id: 1 }, ...changes });
  const found = newestKept([
    artifact(1), artifact(2, { name: 'kept-captures.2' }),
    artifact(3, { expired: true }),
    artifact(4, { workflow_run: { head_branch: 'other', repository_id: 1, head_repository_id: 1 } }),
    artifact(5, { workflow_run: { head_branch: 'main', repository_id: 1, head_repository_id: 2 } }),
    artifact(6, { name: 'kept-captures-other.1' }),
  ], { name: 'kept-captures', branch: 'main' });
  assert.equal(found.id, 2);
});
