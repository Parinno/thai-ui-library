// node --test gallery/qa/product-icon.test.mjs
// Intent (issue #84): a page that lists every product must not ask storage for every logo at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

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

test('only a logo marked as on screen is asked for before it nears the screen', async () => {
  const { default: ProductIcon } = await import('../components/product-icon.tsx');
  const render = (extra) => renderToStaticMarkup(createElement(ProductIcon, { name: 'Example Bank', iconUrl: '/img/icons/logo.png', iconWidth: 64, iconHeight: 64, size: 'small', ...extra }));

  assert.match(render({}), /<img [^>]*loading="lazy"/);
  assert.match(render({ priority: true }), /<img [^>]*loading="eager"/);
});
