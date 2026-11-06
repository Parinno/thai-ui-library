// Seam 1: a local static server standing in for real Websites.
// Serves tests/fixtures/sites/<host>/<path> by the request's Host header.
// A site's redirects.json ({ "/path/": "/location" }) answers those paths with a 302.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/sites');

function redirectsOf(host) {
  const file = path.join(SITES, host, 'redirects.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

export async function startFixtureServer() {
  const server = http.createServer((req, res) => {
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const location = redirectsOf(host)[urlPath];
    if (location) {
      res.writeHead(302, { location }).end();
      return;
    }
    if (urlPath.endsWith('/')) urlPath += 'index.html';
    const file = path.resolve(SITES, host, '.' + urlPath);
    if (!file.startsWith(path.join(SITES, host) + path.sep) || !fs.existsSync(file)) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    // Chromium flag value that sends every *.fixture.test request here, plus *.elsewhere.test
    // for fixture pages that must count as another registrable domain.
    hostResolverRules: `MAP *.fixture.test 127.0.0.1:${port}, MAP *.elsewhere.test 127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
