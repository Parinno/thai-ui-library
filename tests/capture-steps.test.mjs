// Seam 1: capture steps that make a page capture survive real Websites (#14).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { startFixtureServer } from './support/fixture-server.mjs';
import { freshTestStore } from './support/test-store.mjs';
import { createLocalFolderStorage } from '../src/storage.mjs';
import { runOrchestrator as runCli, screensOf as storedScreensOf, lastRunReport } from './support/orchestrator.mjs';

let fixtures, store, storage;

before(async () => {
  fixtures = await startFixtureServer();
  store = await freshTestStore();
  storage = createLocalFolderStorage(store.storageDir);
});
after(async () => {
  await store.db.end();
  await fixtures.close();
});

const runOrchestrator = (...domains) => runCli(store, fixtures, ['--only', domains.join(',')]);
const screensOf = (domain) => storedScreensOf(store, domain);
const problemsOf = (report, domain) => report.problems.filter((p) => p.domain === domain);

test('each consent style is cleared before the screenshot', async () => {
  const styles = ['onetrust', 'cookieyes', 'thai-button', 'close-icon', 'escape'].map((s) => `consent-${s}.fixture.test`);
  await runOrchestrator(...styles);

  const report = await lastRunReport(store);
  for (const domain of styles) {
    const screens = await screensOf(domain);
    assert.deepEqual(screens.map((s) => s.viewport), ['desktop', 'mobile'], domain);
    for (const screen of screens) {
      assert.match(screen.tile_text, /หน้าแรก/, domain);
      assert.doesNotMatch(screen.tile_text, /คุกกี้/, `${domain} ${screen.viewport} still shows the banner`);
    }
    // cleared by the consent pass itself, not just hidden as a fixed element
    assert.deepEqual(problemsOf(report, domain), [], domain);
  }
});

test('a fixed chat bubble is hidden; a fixed app shell holding the page text is not', async () => {
  await runOrchestrator('chat-bubble.fixture.test', 'app-shell.fixture.test');

  for (const screen of await screensOf('chat-bubble.fixture.test')) {
    assert.match(screen.tile_text, /หน้าแรก/);
    assert.doesNotMatch(screen.tile_text, /แชท/);
  }
  const appShell = await screensOf('app-shell.fixture.test');
  assert.equal(appShell.length, 2);
  for (const screen of appShell) assert.match(screen.tile_text, /แอปทั้งหน้า/);
});

test('a lazy-loaded image appears in the stored Screen', async () => {
  await runOrchestrator('lazy-image.fixture.test');

  const [desktop] = await screensOf('lazy-image.fixture.test');
  // the image sits at 1,800–2,100 CSS px; desktop scale is 1
  const { data } = await sharp(await storage.get(desktop.image_key_full))
    .extract({ left: 150, top: 1950, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  assert.ok(data[0] > 200 && data[1] < 50 && data[2] < 50, `expected red, got rgb(${[...data.subarray(0, 3)]})`);
  assert.deepEqual(problemsOf(await lastRunReport(store), 'lazy-image.fixture.test'), []);
});

test('an image that never loads marks the page degraded', async () => {
  await runOrchestrator('lazy-missing.fixture.test');

  const problems = problemsOf(await lastRunReport(store), 'lazy-missing.fixture.test');
  assert.deepEqual(problems.map((p) => [p.viewport, p.outcome, p.reasons]), [
    ['desktop', 'degraded', ['1 image missing']],
    ['mobile', 'degraded', ['1 image missing']],
  ]);
  assert.equal((await screensOf('lazy-missing.fixture.test')).length, 2);
});

test('an over-tall page is capped and marked degraded', async () => {
  await runOrchestrator('long.fixture.test');

  const report = await lastRunReport(store);
  // ~20,000 CSS px: under the 30,000 desktop cap, over the 15,000 mobile cap
  assert.deepEqual(problemsOf(report, 'long.fixture.test').map((p) => [p.viewport, p.outcome, p.reasons]), [
    ['mobile', 'degraded', ['height capped at 15000 px']],
  ]);
  assert.deepEqual(report.outcomes, { ok: 1, degraded: 1, blocked: 0, error: 0 });
});

test('a 403 and a captcha page are blocked after one retry, and the run carries on', async () => {
  await runOrchestrator('forbidden.fixture.test', 'captcha.fixture.test', 'short.fixture.test');

  const report = await lastRunReport(store);
  assert.deepEqual(problemsOf(report, 'forbidden.fixture.test').map((p) => [p.viewport, p.outcome, p.reasons]), [
    ['desktop', 'blocked', ['HTTP 403']],
    ['mobile', 'blocked', ['HTTP 403']],
  ]);
  for (const problem of problemsOf(report, 'captcha.fixture.test')) {
    assert.equal(problem.outcome, 'blocked');
    assert.deepEqual(problem.reasons, ['captcha page: "just a moment"']);
  }
  assert.equal((await screensOf('forbidden.fixture.test')).length, 0);
  assert.equal((await screensOf('short.fixture.test')).length, 2);
  assert.deepEqual(report.outcomes, { ok: 2, degraded: 0, blocked: 4, error: 0 });
  // the page picker's one look at the home page, then first try + one retry per viewport
  assert.equal(fixtures.pageRequests.filter((r) => r.host === 'forbidden.fixture.test').length, 5);
});

test('pages on the same host are never fetched concurrently', async () => {
  // slow.fixture.test answers each page after 400 ms, so overlapping fetches would show
  await runOrchestrator('slow.fixture.test');

  const fetches = fixtures.pageRequests.filter((r) => r.host === 'slow.fixture.test').sort((a, b) => a.startedAt - b.startedAt);
  // the page picker's one look at the home page, then desktop and mobile
  assert.equal(fetches.length, 3);
  for (let i = 1; i < fetches.length; i++) {
    assert.ok(fetches[i].startedAt >= fetches[i - 1].finishedAt, `fetch ${i} started before fetch ${i - 1} finished`);
  }
});

test('a page that only mentions reCAPTCHA is stored, a bare challenge page is blocked', async () => {
  await runOrchestrator('recaptcha-mention.fixture.test', 'captcha-body.fixture.test');

  const report = await lastRunReport(store);
  assert.deepEqual(problemsOf(report, 'recaptcha-mention.fixture.test'), []);
  assert.equal((await screensOf('recaptcha-mention.fixture.test')).length, 2);
  for (const problem of problemsOf(report, 'captcha-body.fixture.test')) {
    assert.equal(problem.outcome, 'blocked');
    assert.deepEqual(problem.reasons, ['captcha page: "captcha"']);
  }
  assert.equal((await screensOf('captcha-body.fixture.test')).length, 0);
});
