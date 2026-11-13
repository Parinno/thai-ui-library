// node --test gallery/qa/list-image.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLibraryQuery, loadPublishedLibrary } from '../../src/library-query.mjs';
import { imageUrlFor, listImageUrl, listImageUrlFromScreens } from '../lib/list-image.ts';

const fixtureDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures/library');

test('a list image uses the public file for the version the query chose', () => {
  const library = loadPublishedLibrary(fixtureDir);
  const query = createLibraryQuery(library, { imageUrlFor });
  const section = query.getSection({ access: 'public', id: 'example-bank.test__funds__mobile__t0' });
  const url = listImageUrlFromScreens(section, library.screens);

  assert.match(section.imageUrl, /\/img\/full\/243fc398adee9267394f8d5a600435623f03ef16aedbb2d75b9f24b9d4362c0d\.jpg$/);
  assert.equal(url, '/img/public/4522cf16c9b63b0689ccabf556579442d336684e840cbacfe31051e548fdf289.jpg');
});

test('a newer pending version does not replace the public file of the servable one', () => {
  const library = loadPublishedLibrary(fixtureDir);
  const query = createLibraryQuery(library, { imageUrlFor });
  const section = query.getSection({ access: 'public', id: 'example-bank.test__funds__desktop__t0' });
  const url = listImageUrlFromScreens(section, library.screens);

  assert.match(section.imageUrl, /\/img\/full\/8cfb7fb27823dc10280946981efc3d8e2a17339ecf7507a999fb2a9b36ab735c\.jpg$/);
  assert.equal(url, '/img/public/a7bd5bd116536e8b7b63288ed67f90232117fd806bfbc2d0617014f59d7e9076.jpg');
});

test('a list image falls back to the full file when the public variant is missing', () => {
  const full = '/img/full/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg';
  assert.equal(listImageUrl(full, { imageKeyFull: 'images/full/aaa.jpg', imageKeyPublic: null }), full);
  assert.equal(listImageUrl(full, { imageKeyFull: 'images/full/aaa.jpg', imageKeyPublic: '' }), full);
  assert.equal(listImageUrl(full, undefined), full);

  const screens = [{
    id: 's',
    versions: [
      { imageKeyFull: 'images/full/old.jpg', imageKeyPublic: 'images/public/old.jpg' },
      { imageKeyFull: 'images/full/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg', imageKeyPublic: null },
    ],
  }];
  assert.equal(listImageUrlFromScreens({ id: 's', imageUrl: full }, screens), full);
  assert.equal(
    listImageUrlFromScreens({ id: 's', imageUrl: '/img/full/old.jpg' }, screens),
    '/img/public/old.jpg',
  );
  assert.equal(listImageUrlFromScreens({ id: 'missing', imageUrl: full }, screens), full);
});
