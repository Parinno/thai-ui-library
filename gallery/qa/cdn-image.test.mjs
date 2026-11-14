// node --test gallery/qa/cdn-image.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readsImagesFromCdn } from '../lib/image-source.ts';

test('a gallery that is not the Vercel origin reads images from the CDN', () => {
  assert.equal(readsImagesFromCdn({}), true);
  assert.equal(readsImagesFromCdn({ VERCEL: '0' }), true);
  assert.equal(readsImagesFromCdn({ VERCEL: '1' }), false);
});
