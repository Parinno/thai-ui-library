// Which Sections count as blank. Intent: the captain's report of empty page shots, and the approved rule: at least
// 97% one colour with at most 0.2% ink, while sparse pages that hold real words are kept.
// The images are Sections the library published (their 720 px public copies).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isBlankMeasure, measureSection } from '../src/blank-section.mjs';

const SECTIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/sections');
const isBlank = async (file) => isBlankMeasure(await measureSection(path.join(SECTIONS, file)));

test('an empty ad slot with nothing but its tiny ADS label is blank', async () => {
  assert.equal(await isBlank('pantip.com-empty-ad-slot.jpg'), true);
});

test('a nearly empty page that says something is kept', async () => {
  assert.equal(await isBlank('kapook.com-could-not-load.jpg'), false);
  assert.equal(await isBlank('nissan.co.th-header-only.jpg'), false);
});
