// The scheduled run's commands (scripts/cloud-run.mjs) against a stand-in GitHub and bucket: the gate, the trial, the handover
// between writers, the drill and the alert. Intent: the approved plan for it (ADR 0011).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { FREE_TIER_LIMIT_BYTES, TRIAL_LIMIT_BYTES, STORAGE_WARN_BYTES, ALERT_MARKER, STORAGE_WARN_MARKER, storageWarningDue } from '../src/cloud-gates.mjs';
import { createB2Storage } from '../src/storage.mjs';
import { writerOf, MACHINE, MACHINE_LOCK, SWITCHING, WORKFLOW } from '../src/writer.mjs';
import { freshTestStore } from './support/test-store.mjs';
import { bucket, command, githubStandIn, s3 } from './support/cloud.mjs';
import { REPO } from './support/repo.mjs';

test('a prefix nobody has claimed belongs to the machine', async () => {
  assert.equal(await writerOf(bucket()), MACHINE);
});


test('a run that cannot read the repository, or count the minutes of a private one, does not go ahead', async (t) => {
  const output = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-gate-')), 'output');
  t.after(() => fs.rmSync(path.dirname(output), { recursive: true, force: true }));
  const unread = await command(t, 'gate', { env: { GITHUB_OUTPUT: output }, answer: (req, res) => { res.writeHead(502); res.end(); } });
  assert.equal(unread.failed, true);
  assert.match(unread.stderr, /GitHub answered 502 to the repository read/);
  const uncounted = await command(t, 'gate', {
    env: { GITHUB_OUTPUT: output },
    answer: (req, res) => {
      if (req.url !== '/repos/owner/repo') { res.writeHead(502); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"visibility":"private","private":true}');
    },
  });
  assert.equal(uncounted.failed, true);
  assert.match(uncounted.stderr, /GitHub answered 502 to \/actions\/runs/);
  assert.equal(fs.existsSync(output), false);
});

// Stands in for GitHub and the bucket of a trial; `running` is how many capture runs are unfinished.
async function trial(t) {
  const store = await freshTestStore();
  t.after(() => store.close());
  const it = { objects: {}, sizes: [0], running: 0, during: null, store };
  it.answer = async (req, res) => {
    if (!req.url.startsWith('/repos/')) return s3(req, res, it);
    const { during } = it;
    it.during = null;
    await during?.();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ total_count: req.url.includes('status=in_progress') ? it.running : 0, workflow_runs: [] }));
  };
  it.ask = (name, options = {}) => command(t, name, { env: { GITHUB_REF: '', B2_ROOT: 'trial/', DATABASE_URL: store.databaseUrl }, answer: it.answer, ...options });
  return it;
}

// The case a calendar month misses: a run of 31 January re-run on 1 March, across a 28-day February.
test('a re-run of a run created before last month counts against this month', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-gate-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const clock = path.join(dir, 'clock.mjs');
  fs.writeFileSync(clock, `const Real = Date; const shift = Real.parse('2027-03-01T05:00:00Z') - Real.now();
globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + shift])); } static now() { return Real.now() + shift; } };`);
  const first = { id: 7, status: 'completed', run_attempt: 1, created_at: '2027-01-31T01:00:00Z', run_started_at: '2027-01-31T01:00:00Z', updated_at: '2027-01-31T02:00:00Z' };
  const again = { ...first, run_attempt: 2, run_started_at: '2027-03-01T01:00:00Z', updated_at: '2027-03-01T02:30:00Z' };
  const result = await command(t, 'gate', {
    node: ['--import', clock],
    answer: githubStandIn((req) => {
      const since = decodeURIComponent(req.url).match(/created=>=([\d-]+)/)?.[1];
      const listed = since && again.created_at.slice(0, 10) >= since ? [again] : [];
      const jobs = [first, again].map((run) => ({ run_id: run.id, run_attempt: run.run_attempt, status: run.status, started_at: run.run_started_at, completed_at: run.updated_at }));
      return req.url.includes('/jobs') ? { total_count: jobs.length, jobs } : { total_count: listed.length, workflow_runs: listed };
    }, { objects: { 'state/pointer.json': '{"publishedAt":"2027-02-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}' } }),
  });
  assert.match(result.stdout, /running; 90 workflow minutes used/, result.stderr);
});

// Issue #106: stay inside the free 2,000 minutes. CI's come out of the same allowance, and GitHub bills each of its
// three side-by-side jobs.
test('the minutes of every job of every workflow count toward the month\'s limit', async (t) => {
  const now = new Date();
  const after = (minutes) => new Date(now.getTime() + minutes * 60_000).toISOString();
  // one CI run, started this month whatever the day: 600 minutes on the clock, 1,800 billed
  const ci = { id: 7, name: 'CI', status: 'completed', run_attempt: 1, run_started_at: now.toISOString(), updated_at: after(600) };
  const jobs = [1, 2, 3].map((id) => ({ id, run_id: 7, run_attempt: 1, status: 'completed', conclusion: 'success', started_at: now.toISOString(), completed_at: after(600) }));
  const result = await command(t, 'gate', {
    answer: githubStandIn((req) => {
      const listed = req.url.includes('/workflows/') ? [] : [ci];
      return req.url.includes('/jobs') ? { total_count: jobs.length, jobs } : { total_count: listed.length, workflow_runs: listed };
    }, { objects: { 'state/pointer.json': '{"publishedAt":"2026-01-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}' } }),
  });
  assert.match(result.stdout, /skipped: 1800 workflow minutes used this month/, result.stderr);
});

// Standard runners are free in a public repository, so its minutes neither count nor stop a run. Internal ones are billed.
test('only a repository that is not public has its minutes counted against the month\'s limit', async (t) => {
  const now = new Date();
  const after = (minutes) => new Date(now.getTime() + minutes * 60_000).toISOString();
  const run = { id: 7, name: 'CI', status: 'completed', run_attempt: 1, run_started_at: now.toISOString(), updated_at: after(1800) };
  const jobs = [{ id: 1, run_id: 7, run_attempt: 1, status: 'completed', conclusion: 'success', started_at: now.toISOString(), completed_at: after(1800) }];
  const gate = (visibility) => command(t, 'gate', {
    answer: githubStandIn((req) => {
      if (req.url === '/repos/owner/repo') return { visibility, private: visibility !== 'public' };
      return req.url.includes('/jobs') ? { total_count: jobs.length, jobs } : { total_count: 1, workflow_runs: [run] };
    }, { objects: { 'state/pointer.json': '{"publishedAt":"2026-01-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}' } }),
  });
  const open = await gate('public');
  assert.match(open.stdout, /running; the repository is public, so its workflow minutes are free and not counted/, open.stderr);
  assert.deepEqual(open.requests.filter((request) => request.url.includes('/actions/')), []);
  for (const visibility of ['private', 'internal']) {
    const billed = await gate(visibility);
    assert.match(billed.stdout, /skipped: 1800 workflow minutes used this month/, billed.stderr);
  }
});

// The approved 9 GB ceiling: a trial writes only after a grant found room while no live write was under way.
test('a trial is allowed to write only after the whole bucket is found to have room and no live write is under way', async (t) => {
  const it = await trial(t);
  const gate = async () => (await it.ask('gate')).stdout;
  const refused = async (why) => {
    assert.match((await it.ask('trial-allowance')).stderr, why);
    assert.match(await gate(), /no verified storage headroom/);
  };

  // the machine's data service is uploading
  await it.store.db.query('SELECT pg_advisory_lock(hashtext($1))', [MACHINE_LOCK]);
  await refused(/running on this machine/);
  await it.store.db.query('SELECT pg_advisory_unlock_all()');
  // a workflow run is under way
  it.running = 1;
  await refused(/Capture run is in_progress/);
  it.running = 0;
  it.sizes = [FREE_TIER_LIMIT_BYTES];
  await refused(/no room for a trial/);
  assert.deepEqual(it.objects, {}, 'a refused first grant keeps no room');
  it.sizes = [0];
  // a trial that asks while the grant is still checking, or after it stopped there, is refused
  let meanwhile;
  it.during = async () => { meanwhile = await gate(); };
  assert.equal((await it.ask('trial-allowance')).failed, false);
  assert.match(meanwhile, /no verified storage headroom/);
  assert.match(await gate(), /no state has been handed over/);
});

// The approved 9 GB ceiling: a write already sent may still land, so a refused renewal keeps the room and ends the writing.
test('a refused renewal keeps the room of a write still under way, and the trial writes nothing more', async (t) => {
  const it = await trial(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-trial-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const queue = path.join(dir, 'queue.jsonl');
  fs.writeFileSync(queue, 'https://a.test/\n');
  assert.equal((await it.ask('trial-allowance')).failed, false);
  let renewal;
  const result = await it.ask('handover', {
    args: ['--trial-queue', queue],
    answer: async (req, res) => {
      // the first state file is held until a renewal has been refused
      if (req.method === 'PUT' && req.url.includes('files.tar.gz')) {
        it.sizes = [FREE_TIER_LIMIT_BYTES];
        renewal = await it.ask('trial-allowance');
      }
      return it.answer(req, res);
    },
  });
  assert.match(renewal.stderr, /no room for a trial/);
  assert.ok('trial/state/allowance.json' in it.objects);
  assert.match(result.stderr, /no verified storage headroom/);
  const written = result.requests.filter((request) => request.method === 'PUT').map((request) => request.url.split('?')[0].split('/').at(-1));
  assert.deepEqual(written, ['writer.json', 'files.tar.gz']);
});

// The approved one-writer rule (ADR 0011). B2 has no conditional write, so authority moves only once the old side has
// ended, and the machine gets it back only after its restore is checked.
test('the writer moves only when the old side has ended, and back to the machine only after a checked restore', async (t) => {
  const store = await freshTestStore();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-back-'));
  t.after(async () => { await store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  let writer = WORKFLOW;
  let running = 0;
  const ask = (name, args = [], env = {}) => command(t, name, {
    args,
    env: { GITHUB_REF: '', DATABASE_URL: store.databaseUrl, PUBLISHED_STORE: dir, ...env },
    answer: githubStandIn((req) => ({ total_count: req.url.includes('/workflows/capture.yml/') && req.url.includes('status=in_progress') ? running : 0 }), { objects: {
      'published/writer.json': JSON.stringify({ writer }), 'published/library.json': '{"products":[],"screens":[]}',
      'state/pointer.json': '{"set":"s1","libraryMd5":"e"}', 'state/sets/s1/database.dump': 'dump', 'state/sets/s1/files.tar.gz': 'files',
    } }),
  });
  const moves = ({ requests }) => requests.filter((request) => request.method === 'PUT').map((request) => /"writer":"(\w+)"/.exec(request.body)[1]);
  const download = path.join(dir, 'state');

  // an upload or another change of writer is under way on this machine
  await store.db.query('SELECT pg_advisory_lock(hashtext($1))', [MACHINE_LOCK]);
  for (const [name, args] of [['handover', ['--replace']], ['give-back', [download]], ['resume-machine', []]]) {
    const held = await ask(name, args);
    assert.match(held.stderr, /running on this machine/, name);
    assert.deepEqual(moves(held), [], name);
  }
  await store.db.query('SELECT pg_advisory_unlock_all()');

  const ahead = await ask('handover', ['--replace']);
  assert.match(ahead.stderr, /give-back first/);
  assert.deepEqual(moves(ahead), []);
  assert.match((await ask('resume-machine')).stderr, /run give-back first/);

  running = 1;
  const early = await ask('give-back', [download]);
  assert.match(early.stderr, /Capture run is in_progress/);
  assert.deepEqual(moves(early), [SWITCHING, WORKFLOW]);
  assert.equal(fs.existsSync(download), false);

  running = 0;
  const back = await ask('give-back', [download]);
  assert.equal(back.failed, false, back.stderr);
  assert.deepEqual(moves(back), [SWITCHING]);

  // an interrupted give-back leaves the marker switching with a run that may still write
  writer = SWITCHING;
  running = 1;
  for (const [name, args] of [['resume-machine', []], ['handover', ['--replace']]]) {
    const pending = await ask(name, args);
    assert.match(pending.stderr, /Capture run is in_progress/, name);
    assert.equal(pending.requests.some((request) => request.method === 'PUT'), false, name);
  }
  running = 0;

  // the restore cannot be checked here, so the machine does not get to write
  const unchecked = await ask('resume-machine');
  assert.match(unchecked.stderr, /set PG_CONTAINER/);
  assert.deepEqual(moves(unchecked), []);
});

// The approved 9 GB ceiling covers the live side and a trial together.
test('a measure of the whole bucket counts a trial\'s full share for as long as its allowance exists', async (t) => {
  const objects = { 'state/pointer.json': '{"publishedAt":"2000-01-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}' };
  const answer = githubStandIn(() => ({ total_count: 0, workflow_runs: [] }), { objects, sizes: [FREE_TIER_LIMIT_BYTES - 1000] });
  assert.match((await command(t, 'gate', { answer })).stdout, /running; 0 workflow minutes used/);
  // ended long ago, but a write sent under it may not have landed
  objects['trial/state/allowance.json'] = '{"until":"2000-01-01T00:00:00Z"}';
  assert.match((await command(t, 'gate', { answer })).stdout, /skipped: the bucket holds /);

  const server = http.createServer((req, res) => s3(req, res, { objects, sizes: [500] }));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const at = (sizePrefix) => createB2Storage({ bucket: 'b', endpoint: `http://127.0.0.1:${server.address().port}`, region: 'r', keyId: 'id', applicationKey: 'key', sizePrefix });
  for (const trialBytes of [0, 100]) {
    objects['trial/published/a.jpg'] = 'x'.repeat(trialBytes);
    const others = 500 + objects['state/pointer.json'].length + objects['published/writer.json'].length;
    assert.equal(await at('').bucketBytes(), others + TRIAL_LIMIT_BYTES);
  }
  // the trial's own measure is of what it holds
  assert.equal(await at('trial/').bucketBytes(), 500 + objects['trial/state/allowance.json'].length + 100);
});

// The drill's comment must mean the deliberate failure happened (ADR 0011).
test('a drill says it got to its deliberate failure, and a run that fails setting up does not', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-drill-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [root, reached] of [['', false], ['trial/', true]]) {
    const output = path.join(dir, `output-${reached}`);
    const result = await command(t, 'run', { env: { FAIL_FOR_DRILL: '1', B2_ROOT: root, GITHUB_REF: '', GITHUB_OUTPUT: output }, answer: (req, res) => res.end('{}') });
    assert.equal(result.failed, true);
    assert.equal(fs.existsSync(output) && fs.readFileSync(output, 'utf8') === 'drill=reached\n', reached, result.stderr);
  }
});

test('a drill cannot run against the live data', async (t) => {
  const result = await command(t, 'run', { env: { FAIL_FOR_DRILL: '1' }, answer: (req, res) => res.end('{}') });
  assert.match(result.stderr, /only under trial\//);
});

test('a live run started outside the workflow, which a change of writer could not see, is refused', async (t) => {
  const result = await command(t, 'run', { answer: (req, res) => res.end('{}') });
  assert.match(result.stderr, /only in the Capture workflow/);
  assert.deepEqual(result.requests, []);
});

test('a run of another branch cannot use the live prefixes', async (t) => {
  const result = await command(t, 'gate', { env: { GITHUB_REF: 'refs/heads/tmp/try' }, answer: (req, res) => res.end('{}') });
  assert.match(result.stderr, /writes only under trial\//);
  assert.deepEqual(result.requests, []);
});

test('the alert is still posted when the packages could not be installed', async (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-bare-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  for (const folder of ['scripts', 'src']) fs.cpSync(path.join(REPO, folder), path.join(repo, folder), { recursive: true });
  const result = await command(t, 'alert', {
    repo, env: { RUN_FAILED: '1' },
    answer: (req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(req.method === 'GET' ? '[]' : '{}'); },
  });
  assert.equal(result.failed, false, result.stderr);
  assert.match(result.requests.find((request) => request.method === 'POST').body, /capture-alert/);
});

// Intent: THUL-12 part deepen-sites, "warn on issue #73 at 8 GB; keep the 9 GiB stop".
describe('the storage warning', () => {
  const GIB = 1024 ** 3;
  const GB = 1_000_000_000;
  // Runs the gate with the bucket at `bytes`. Returns the requests it made to GitHub's issue 73 comments.
  async function gateAt(t, bytes, { comments = [], env = {}, objects = {} } = {}) {
    const result = await command(t, 'gate', {
      env,
      answer: githubStandIn((req) => {
        if (req.url.includes('/issues/73/comments')) return req.method === 'GET' ? comments : {};
        return { total_count: 0, workflow_runs: [] };
      }, { sizes: [bytes], objects: { 'state/pointer.json': '{"publishedAt":"2026-01-01T00:00:00Z"}', 'published/writer.json': '{"writer":"workflow"}', ...objects } }),
    });
    const onIssue = result.requests.filter((request) => request.url.includes('/issues/73/comments'));
    return { ...result, read: onIssue.filter((request) => request.method === 'GET'), posted: onIssue.filter((request) => request.method === 'POST') };
  }

  test('nothing is posted, and no comment is read, below 8 GB; one comment is posted from 8 GB while the run still goes ahead', async (t) => {
    const below = await gateAt(t, 8 * GB - 4096);
    assert.deepEqual([below.posted, below.read], [[], []], below.stderr);
    assert.match(below.stdout, /running;/);
    const above = await gateAt(t, 8.1 * GB);
    assert.equal(above.posted.length, 1, above.stderr);
    assert.match(above.posted[0].body, /storage-warning/);
    assert.match(above.posted[0].body, /8\.1 GB/);
    assert.match(above.stdout, /running;/);
  });

  test('the warning is posted once a day, and also when the stop at 9 GiB has already held the run back', async (t) => {
    const said = { body: `${STORAGE_WARN_MARKER}\nthe bucket holds 8.1 GB`, created_at: new Date(Date.now() - 3_600_000).toISOString() };
    assert.deepEqual((await gateAt(t, 8.5 * GB, { comments: [said] })).posted, []);
    const stopped = await gateAt(t, 9.1 * GIB);
    assert.equal(stopped.posted.length, 1);
    assert.match(stopped.stdout, /skipped: the bucket holds/);
  });

  test('a trial that is allowed to run, and has its own small share, never warns about the live bucket', async (t) => {
    const allowance = JSON.stringify({ until: new Date(Date.now() + 3_600_000).toISOString() });
    const trial = await gateAt(t, 8.5 * GB, { env: { GITHUB_REF: '', B2_ROOT: 'trial/' }, objects: { 'trial/state/pointer.json': '{"publishedAt":"2026-01-01T00:00:00Z"}', 'trial/published/writer.json': '{"writer":"workflow"}', 'trial/state/allowance.json': allowance } });
    assert.doesNotMatch(trial.stdout, /no verified storage headroom/, trial.stderr);
    assert.deepEqual([trial.posted, trial.read], [[], []]);
  });

  test('a comment from an earlier day does not hold the next one back, and an alert comment is not the warning', () => {
    const now = new Date('2026-01-10T12:00:00Z');
    const old = { body: STORAGE_WARN_MARKER, created_at: '2026-01-09T11:00:00Z' };
    const alert = { body: ALERT_MARKER, created_at: '2026-01-10T11:00:00Z' };
    assert.equal(storageWarningDue({ bucketBytes: STORAGE_WARN_BYTES, comments: [old, alert], now }), true);
    assert.equal(storageWarningDue({ bucketBytes: STORAGE_WARN_BYTES - 1, comments: [], now }), false);
  });
});
