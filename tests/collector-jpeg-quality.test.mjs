// Intent: preserve image quality before the publisher converts a capture to WebP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { capture } from '../collector/page-capture.mjs';
import './support/fast-collector.mjs';

function quantizationTables(jpeg) {
  const tables = [];
  for (let offset = 2; offset < jpeg.length;) {
    assert.equal(jpeg[offset], 0xff);
    const marker = jpeg[offset + 1];
    if (marker === 0xda) break;
    const length = jpeg.readUInt16BE(offset + 2);
    if (marker === 0xdb) tables.push(jpeg.subarray(offset + 4, offset + 2 + length).toString('hex'));
    offset += 2 + length;
  }
  assert.ok(tables.length);
  return tables;
}

test('a captured JPEG uses Chromium quality 85 before WebP conversion', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-quality-'));
  const fixture = fs.readFileSync(new URL('./fixtures/pages/slide-menu.html', import.meta.url));
  const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(fixture); });
  let browser;
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    browser = await chromium.launch();
    const url = `http://127.0.0.1:${server.address().port}/`;
    const result = await capture(browser, url, 'desktop', 'home', { shotsDir: dir });
    assert.equal(result.shot, 'ok');
    const actual = fs.readFileSync(path.join(dir, '127.0.0.1__home__desktop.jpg'));
    const page = await browser.newPage();
    await page.goto(url);
    const expected = await page.screenshot({ type: 'jpeg', quality: 85 });
    assert.deepEqual(quantizationTables(actual), quantizationTables(expected));
  } finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
