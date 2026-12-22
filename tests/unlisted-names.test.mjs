// Intent: the weekly name read and the Capture workflow both list the websites and pages with no line in
// data/names/ (docs/agents/weekly-names.md). Fixture: the library fixture, whose example.test sites and pages
// no list names. Failure: an unnamed site or page must appear, and the report must name its library first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePublishedLibrary } from '../src/library-query.mjs';
import { unlistedNames, unlistedReport, writeUnlistedReport } from '../src/unlisted-names.mjs';

const fixtureText = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'library', 'library.json'), 'utf8');
const library = parsePublishedLibrary(fixtureText);

test('an unnamed website and page are listed, with the name the rules give them', () => {
  const { sites, pages } = unlistedNames(library);
  assert.deepEqual(sites.find((site) => site.domain === 'example-bank.test'), { domain: 'example-bank.test', name: 'Example Bank' });
  assert.deepEqual(pages.find((page) => page.url === 'https://example-bank.test/funds'), {
    url: 'https://example-bank.test/funds', name: 'Funds', title: 'กองทุนทั้งหมด Example Bank',
  });
});

test('the report opens with the library it was read from, then one tab-separated line per name', () => {
  const text = unlistedReport(library, { libraryMd5: 'abc123', generatedAt: '2026-12-19T23:38:30Z' });
  const lines = text.trimEnd().split('\n');
  assert.equal(lines[0], '# library abc123, generated 2026-12-19T23:38:30Z');
  assert.ok(lines.includes('example-bank.test\tExample Bank'));
  assert.ok(lines.includes('https://example-bank.test/funds\tFunds\tกองทุนทั้งหมด Example Bank'));
});

test('a report that cannot be written is returned as a failure, never thrown', () => {
  const folder = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'unlisted-'));
  const missing = path.join(folder, 'no-such-folder', 'unlisted-names.txt');
  const result = writeUnlistedReport(missing, library, { libraryMd5: 'abc123', generatedAt: '2026-12-19T23:38:30Z' });
  assert.equal(result.written, false);
  assert.match(result.error, /ENOENT/);
  const file = path.join(folder, 'unlisted-names.txt');
  assert.deepEqual(writeUnlistedReport(file, library, { libraryMd5: 'abc123', generatedAt: 'x' }), { written: true });
  assert.match(fs.readFileSync(file, 'utf8'), /^# library abc123, generated x\n/);
  fs.rmSync(folder, { recursive: true });
});

test('a library read straight from JSON, without a flows list, gives the same names', () => {
  const raw = JSON.parse(fixtureText);
  assert.deepEqual(unlistedNames(raw), unlistedNames(library));
});
