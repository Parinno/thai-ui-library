// Seam 1: a local static server standing in for real Websites.
// Serves <sitesDir>/<host>/<path> by the request's Host header (default: tests/fixtures/sites).
// A site's redirects.json ({ "/path/": "/location" }) answers those paths with a 302.
// A site's optional fixture.json changes how its pages answer: { "status": 403 } or { "delayMs": 400 }.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/sites');
const CONTENT_TYPES = { '.html': 'text/html; charset=utf-8', '.png': 'image/png' };

function siteBehaviour(sitesDir, host) {
  const file = path.join(sitesDir, host, 'fixture.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

function redirectsOf(sitesDir, host) {
  const file = path.join(sitesDir, host, 'redirects.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

export async function startFixtureServer({ sitesDir = SITES } = {}) {
  // Every HTML page request, with when it started and finished, for politeness checks.
  const pageRequests = [];
  const server = http.createServer(async (req, res) => {
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const location = redirectsOf(sitesDir, host)[urlPath];
    if (location) {
      res.writeHead(302, { location }).end();
      return;
    }
    if (urlPath.endsWith('/')) urlPath += 'index.html';
    const file = path.resolve(sitesDir, host, '.' + urlPath);
    if (!file.startsWith(path.join(sitesDir, host) + path.sep) || !fs.existsSync(file)) {
      res.writeHead(404).end('not found');
      return;
    }
    const isPage = file.endsWith('.html');
    const request = { host, path: urlPath, startedAt: Date.now(), finishedAt: null };
    if (isPage) pageRequests.push(request);
    const { status = 200, delayMs = 0 } = isPage ? siteBehaviour(sitesDir, host) : {};
    if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    res.writeHead(status, { 'content-type': CONTENT_TYPES[path.extname(file)] || 'application/octet-stream' });
    res.on('finish', () => { request.finishedAt = Date.now(); });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    // Chromium flag value that sends every *.fixture.test request here, plus *.elsewhere.test
    // for fixture pages that must count as another registrable domain.
    hostResolverRules: `MAP *.fixture.test 127.0.0.1:${port}, MAP *.elsewhere.test 127.0.0.1:${port}`,
    pageRequests,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
