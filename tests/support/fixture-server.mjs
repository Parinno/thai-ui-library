// Seam 1: a local static server standing in for real Websites.
// Serves <sitesDir>/<host>/<path> by the request's Host header (default: tests/fixtures/sites).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/sites');

export async function startFixtureServer({ sitesDir = SITES } = {}) {
  const server = http.createServer((req, res) => {
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (urlPath.endsWith('/')) urlPath += 'index.html';
    const file = path.resolve(sitesDir, host, '.' + urlPath);
    if (!file.startsWith(path.join(sitesDir, host) + path.sep) || !fs.existsSync(file)) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    // Chromium flag value that sends every *.fixture.test request here.
    hostResolverRules: `MAP *.fixture.test 127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
