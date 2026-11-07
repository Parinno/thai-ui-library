// node --test gallery/qa/page-type-groups.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupPageTypes, pageTypeGroupId, PAGE_TYPE_GROUPS } from '../lib/page-type-groups.ts';

test('a page type belongs to at most one group', () => {
  const ids = PAGE_TYPE_GROUPS.flatMap((group) => group.members);
  assert.equal(new Set(ids).size, ids.length);
});

test('a page type no group lists lands in Other page types', () => {
  assert.equal(pageTypeGroupId('a-label-added-later'), 'other');
});

test('grouping keeps every page type, in the order given, and drops empty groups', () => {
  const flavors = [{ id: 'news-list' }, { id: 'fund-list' }, { id: 'unknown-type' }, { id: 'fee-schedule' }];
  const groups = groupPageTypes(flavors);
  assert.deepEqual(groups.map((group) => group.id), ['funds-and-markets', 'news-and-media', 'other']);
  assert.deepEqual(groups[0].flavors.map((flavor) => flavor.id), ['fund-list', 'fee-schedule']);
  assert.equal(groups.flatMap((group) => group.flavors).length, flavors.length);
});
