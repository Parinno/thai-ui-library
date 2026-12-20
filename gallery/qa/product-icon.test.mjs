// node --test gallery/qa/product-icon.test.mjs
// Intent (issue #84): a page that lists every product must not ask storage for every logo at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { loadPublishedLibrary } from '../../src/library-query.mjs';

// Node strips types but does not read JSX.
registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith('.tsx')) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(fs.readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});

const fixtureDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures/library');

test('a product logo is asked for only when it nears the screen', async () => {
  const { default: ProductIcon } = await import('../components/product-icon.tsx');
  const product = loadPublishedLibrary(fixtureDir).products[0];

  const html = renderToStaticMarkup(createElement(ProductIcon, { name: product.name, iconUrl: '/img/icons/logo.png', iconWidth: 64, iconHeight: 64, size: 'small' }));

  assert.match(html, /<img [^>]*loading="lazy"/);
});
