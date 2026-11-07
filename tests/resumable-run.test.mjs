// Seam 1: a run records per-Product stage progress, resumes after a kill,
// runs one stage with --stage, and stays inside --only.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { startFixtureServer } from './support/fixture-server.mjs';
import { freshTestStore } from './support/test-store.mjs';
import { runOrchestrator, spawnOrchestrator } from './support/orchestrator.mjs';
import { RUN_LOCK_NAMESPACE } from '../src/store.mjs';

const ALL_FIXTURES = ['short.fixture.test', 'long.fixture.test', 'mixed.fixture.test'];
let fixtures, store;

before(async () => {
  fixtures = await startFixtureServer();
  store = await freshTestStore();
});
after(async () => {
  await store.close();
  await fixtures.close();
});

async function runs() {
  const { rows } = await store.db.query('SELECT id, options, progress, finished_at FROM run ORDER BY id');
  return rows;
}

// Screen Version ids a run wrote, by Product domain.
async function versionIdsByDomain(runId) {
  const { rows } = await store.db.query(
    `SELECT p.domain, array_agg(v.id ORDER BY v.id) AS ids
       FROM screen_version v
       JOIN screen s ON s.id = v.screen_id
       JOIN page pg ON pg.id = s.page_id
       JOIN product p ON p.id = pg.product_id
      WHERE v.run_id = $1
      GROUP BY p.domain`,
    [runId],
  );
  return Object.fromEntries(rows.map((r) => [r.domain, r.ids.map(Number)]));
}

// The change detector stores nothing for a page it already knows, so a test that needs a first capture starts empty.
async function forgetCapturedScreens() {
  await store.db.query('DELETE FROM screen_version');
}

async function waitFor(check, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('timed out waiting');
}

test('a run killed part-way finishes the remaining Products without redoing completed ones', async () => {
  // The pause between pages leaves time to kill the run while the second Product is capturing.
  const child = spawnOrchestrator(store, fixtures, [], { CAPTURE_DELAY_MS: '1000' });
  const exited = new Promise((resolve) => child.on('exit', resolve));
  // Kill once one Product is done and the next has written some, not all, of its Screens.
  const firstDone = await waitFor(async () => {
    const [run] = await runs();
    if (!run) return null;
    const done = ALL_FIXTURES.find((d) => run.progress[d]?.capture === 'done');
    const written = await versionIdsByDomain(run.id);
    const halfWritten = ALL_FIXTURES.some((d) => run.progress[d]?.capture === undefined && written[d]);
    return done && halfWritten && done;
  });
  child.kill('SIGKILL');
  await exited;

  const [killedRun] = await runs();
  assert.equal(killedRun.finished_at, null);
  const pending = ALL_FIXTURES.filter((d) => killedRun.progress[d]?.capture !== 'done');
  assert.ok(pending.length > 0, 'the kill came after every Product was done');
  const beforeResume = await versionIdsByDomain(killedRun.id);

  await runOrchestrator(store, fixtures, []);

  const all = await runs();
  assert.equal(all.length, 1, 'the second start resumed the killed run instead of starting a new one');
  const [resumed] = all;
  assert.notEqual(resumed.finished_at, null);
  for (const domain of ALL_FIXTURES) assert.equal(resumed.progress[domain].capture, 'done', domain);
  const afterResume = await versionIdsByDomain(resumed.id);
  assert.deepEqual(afterResume[firstDone], beforeResume[firstDone], 'a completed Product was captured again');
  for (const domain of pending) assert.ok(afterResume[domain]?.length > 0, `${domain} was not captured`);

  // A Product cut off mid-capture is redone cleanly: one Version per Screen, not two.
  const { rows: duplicates } = await store.db.query(
    'SELECT screen_id FROM screen_version WHERE run_id = $1 GROUP BY screen_id HAVING count(*) > 1',
    [resumed.id],
  );
  assert.deepEqual(duplicates, []);
});

test('--stage runs one stage for all pending Products; re-running a completed stage is a no-op', async () => {
  await forgetCapturedScreens();
  const only = ['--only', 'short.fixture.test,mixed.fixture.test'];

  await runOrchestrator(store, fixtures, [...only, '--stage', 'seed']);
  const afterSeed = (await runs()).at(-1);
  assert.equal(afterSeed.finished_at, null, 'a single stage left the run finished');
  assert.deepEqual(afterSeed.progress, {
    'short.fixture.test': { seed: 'done' },
    'mixed.fixture.test': { seed: 'done' },
  });
  assert.deepEqual(await versionIdsByDomain(afterSeed.id), {}, '--stage seed captured pages');

  await runOrchestrator(store, fixtures, [...only, '--stage', 'capture']);
  const afterCapture = (await runs()).at(-1);
  assert.equal(afterCapture.id, afterSeed.id);
  const captured = await versionIdsByDomain(afterCapture.id);
  assert.deepEqual(Object.keys(captured).sort(), ['mixed.fixture.test', 'short.fixture.test']);

  await runOrchestrator(store, fixtures, [...only, '--stage', 'capture']);
  const again = (await runs()).at(-1);
  assert.equal(again.id, afterSeed.id);
  assert.deepEqual(await versionIdsByDomain(again.id), captured, 're-running capture wrote new Versions');

  // A full run over the same domains finds nothing left to do and closes the run.
  await runOrchestrator(store, fixtures, only);
  const closed = (await runs()).at(-1);
  assert.equal(closed.id, afterSeed.id);
  assert.notEqual(closed.finished_at, null);
  assert.deepEqual(await versionIdsByDomain(closed.id), captured);
});

test('--only limits the run to the listed domains', async () => {
  await forgetCapturedScreens();
  await runOrchestrator(store, fixtures, ['--only', 'long.fixture.test']);

  const run = (await runs()).at(-1);
  assert.deepEqual(Object.keys(run.progress), ['long.fixture.test']);
  assert.deepEqual(Object.keys(await versionIdsByDomain(run.id)), ['long.fixture.test']);
});

test('an unknown --stage is refused before anything runs', async () => {
  const runCount = (await runs()).length;
  await assert.rejects(runOrchestrator(store, fixtures, ['--stage', 'tag']), (error) => error.code === 2);
  assert.equal((await runs()).length, runCount);
});

test('an open run from an earlier month is not resumed; the new month is captured by a new run', async () => {
  await forgetCapturedScreens();
  const domain = 'short.fixture.test';
  const staleProgress = JSON.stringify({ [domain]: { seed: 'done', capture: 'done' } });
  const { rows: [stale] } = await store.db.query(
    `INSERT INTO run (options, progress, started_at)
     VALUES ($1, $2, now() - interval '40 days') RETURNING id`,
    [JSON.stringify({ only: [domain] }), staleProgress],
  );

  await runOrchestrator(store, fixtures, ['--only', domain]);

  const newRun = (await runs()).at(-1);
  assert.notEqual(newRun.id, stale.id, 'last month\'s open run was resumed');
  assert.notEqual(newRun.finished_at, null);
  assert.equal(newRun.progress[domain].capture, 'done');
  assert.ok((await versionIdsByDomain(newRun.id))[domain]?.length > 0, 'the new month was not captured');
});

test('a run another process is already working on is refused and leaves its Versions alone; after it lets go the run resumes', async () => {
  await forgetCapturedScreens();
  const domain = 'short.fixture.test';
  const args = ['--only', domain];
  await runOrchestrator(store, fixtures, [...args, '--stage', 'seed']);
  await runOrchestrator(store, fixtures, [...args, '--stage', 'capture']);
  const openRun = (await runs()).at(-1);
  const captured = await versionIdsByDomain(openRun.id);
  assert.ok(captured[domain]?.length > 0);
  // Rewind capture so a resume would delete this Product's Versions and capture it again.
  await store.db.query(`UPDATE run SET progress = progress #- ARRAY['${domain}', 'capture'] WHERE id = $1`, [openRun.id]);

  // The other process: holds the run's lock on its own connection.
  const otherProcess = new pg.Client({ connectionString: store.databaseUrl });
  await otherProcess.connect();
  try {
    await otherProcess.query('SELECT pg_advisory_lock($1, $2)', [RUN_LOCK_NAMESPACE, openRun.id]);

    await assert.rejects(
      runOrchestrator(store, fixtures, args),
      (error) => error.code === 1 && error.stderr.includes(`run ${openRun.id} is already in progress`),
    );
    assert.deepEqual(await versionIdsByDomain(openRun.id), captured, 'the refused run touched the Versions');
    assert.equal((await runs()).at(-1).id, openRun.id, 'the refused run started a new run');

    await otherProcess.query('SELECT pg_advisory_unlock($1, $2)', [RUN_LOCK_NAMESPACE, openRun.id]);
    await runOrchestrator(store, fixtures, args);
    const resumed = (await runs()).at(-1);
    assert.equal(resumed.id, openRun.id);
    assert.notEqual(resumed.finished_at, null);
    assert.ok((await versionIdsByDomain(openRun.id))[domain]?.length > 0);
  } finally {
    await otherProcess.end();
  }
});
