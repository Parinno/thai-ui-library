// Intent: issue #135. bru.ac.th went on the runner's Thai-connection list through the false refusal #136 fixed, and that list
// lives in the saved state, which a pull request cannot edit. A line in data/released-hosts.txt lets the host back in, once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { readReleases, releaseHosts } from '../collector/released-hosts.mjs';
import { bangkokDay, collectorEnv } from '../src/cloud-gates.mjs';
import { REPO } from './support/repo.mjs';
import { startThaiSites } from './support/thai-sites.mjs';
import './support/fast-collector.mjs';

// The lines Capture run 52061894206 added to the list on Dec 27, 2026, under the header the collector writes.
const HEADER = '# Hosts the collector stopped taking. Delete a line to let one back in.';
const CATHAY = 'cathaypacific.com # 2026-12-27 after 3 hard fails: page.goto: net::ERR_HTTP2_PROTOCOL_ERROR at https://cathaypacific.com/; th.cathaypacific.com: ENOTFOUND';
const KRUWANDEE = 'kruwandee.com # 2026-12-27 denied: captcha';
const AKSORN = 'aksorn.com # 2026-12-27 denied: Attention Required';
const BRU = 'bru.ac.th # 2026-12-27 denied: stylesheet https://www.bru.ac.th/wp-content/uploads/smile_fonts/Defaults/Defaults.css?ver=5.3.26: HTTP 404';
const list = (...lines) => `${[HEADER, ...lines].join('\n')}\n`;
const repositoryReleases = () => readReleases(fs.readFileSync(path.join(REPO, 'data/released-hosts.txt'), 'utf8'));

test('the repository\'s release file takes bru.ac.th\'s Dec 27 refusal off the list and keeps the refusals that were real', () => {
  const { text, released } = releaseHosts(list(CATHAY, KRUWANDEE, AKSORN, BRU), repositoryReleases());
  assert.deepEqual(released, ['bru.ac.th']);
  assert.equal(text, list(CATHAY, KRUWANDEE, AKSORN));
});

test('a release is used once: the host\'s refusal listed after the release\'s date stays', () => {
  const refusedAgain = 'bru.ac.th # 2026-12-29 denied: captcha';
  const { text, released } = releaseHosts(list(KRUWANDEE, refusedAgain), repositoryReleases());
  assert.deepEqual(released, []);
  assert.equal(text, list(KRUWANDEE, refusedAgain));
});

test('the runner\'s collector applies a release before it chooses sites, so the host is captured as a new site in that run with no strikes left', async (t) => {
  const { origin } = await startThaiSites(t);
  const host = 'alfa.localhost';
  const refusedOn = bangkokDay(new Date(Date.now() - 86_400_000));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'released-hosts-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const file = (name) => path.join(work, name);
  fs.mkdirSync(file('seed'));
  fs.mkdirSync(file('state'));
  fs.writeFileSync(file('seed/queue.jsonl'), `${origin('alfa')}/\n`);
  const past = new Date(Date.now() - 60_000);
  fs.utimesSync(file('seed/queue.jsonl'), past, past); // the collector waits out a queue still being written
  const reason = `denied: stylesheet ${origin('alfa')}/missing.css: HTTP 404`;
  fs.writeFileSync(file('state/needs-thai-connection.txt'), list(`${host} # ${refusedOn} ${reason}`));
  fs.writeFileSync(file('state/hard-fails.json'), JSON.stringify({ [host]: { count: 1, reasons: [`${refusedOn}: ${reason}`] } }));
  fs.writeFileSync(file('released-hosts.txt'), `${host} ${refusedOn}\n`);
  const settings = collectorEnv({ repo: REPO, work, out: file('captures'), mode: 'new', limit: 1, watchdogMin: 5 });

  await promisify(execFile)(process.execPath, [path.join(REPO, 'collector/collect.mjs')], {
    env: { ...process.env, ...settings, RELEASED_HOSTS: file('released-hosts.txt'), SITE_EDITIONS: '/dev/null', MIN_FREE_GB: '0' },
  });

  const run = JSON.parse(fs.readFileSync(file('state/last-run.json'), 'utf8'));
  assert.deepEqual([run.counts.selected, run.counts.captured], [1, 1], JSON.stringify(run.sites));
  assert.equal(fs.readFileSync(file('state/needs-thai-connection.txt'), 'utf8'), list());
  assert.deepEqual(JSON.parse(fs.readFileSync(file('state/hard-fails.json'), 'utf8')), {});
});
