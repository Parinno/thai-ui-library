// Stand-ins for the scheduled run's outside services: one B2 prefix, the bucket's XML answers, and GitHub's JSON answers.
import http from 'node:http';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { md5Of } from '../../src/storage.mjs';
import { REPO } from './repo.mjs';

// Stands in for one B2 prefix. An object's etag is the md5 of its bytes, as B2 answers for a single upload.
export function bucket() {
  const objects = new Map();
  const writes = [];
  return {
    objects,
    writes,
    async put(key, bytes) { writes.push(key); objects.set(key, Buffer.from(bytes)); },
    async get(key) { return objects.get(key); },
    async getObject(key) { return objects.has(key) ? { bytes: objects.get(key), etag: md5Of(objects.get(key)) } : null; },
    async head(key) { return objects.has(key) ? { etag: md5Of(objects.get(key)) } : null; },
    async remove(key) { objects.delete(key); },
    async list() { return [...objects].map(([key, bytes]) => ({ key, size: bytes.length, md5: md5Of(bytes) })); },
    async bucketBytes() { return [...objects.values()].reduce((sum, bytes) => sum + bytes.length, 0); },
  };
}

// Stands in for the bucket: `objects` by key, listed as stored versions beside others of the given `sizes`.
export function s3(req, res, { objects = {}, sizes = [] } = {}) {
  const url = new URL(req.url, 'http://bucket');
  if (url.searchParams.has('versions')) {
    const prefix = url.searchParams.get('prefix') ?? '';
    const listed = [...sizes.map((size) => ['k', size]), ...Object.entries(objects).filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key, value.length])];
    res.writeHead(200, { 'Content-Type': 'application/xml' });
    return res.end(`<ListVersionsResult>${listed.map(([key, size]) => `<Version><Key>${key}</Key><VersionId>1</VersionId><Size>${size}</Size></Version>`).join('')}<IsTruncated>false</IsTruncated></ListVersionsResult>`);
  }
  const key = url.pathname.slice('/b/'.length);
  if (req.method === 'DELETE') { delete objects[key]; res.writeHead(204); return res.end(); }
  if (req.method === 'PUT') objects[key] = req.body.slice(Math.max(req.body.indexOf('{'), 0), req.body.lastIndexOf('}') + 1);
  else if (!(key in objects)) { res.writeHead(404, { 'Content-Type': 'application/xml' }); return res.end('<Error><Code>NoSuchKey</Code></Error>'); }
  res.writeHead(200, { ETag: '"e"', 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'GET' ? Buffer.from(objects[key]) : '');
}

// The answer to a request: a request to GitHub's /repos/ gets `reply(req)` as JSON, any other request the bucket's answer.
export function githubStandIn(reply, bucketOptions = {}) {
  return (req, res) => {
    if (!req.url.startsWith('/repos/')) return s3(req, res, bucketOptions);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(reply(req)));
  };
}

// Runs a command of scripts/cloud-run.mjs from `repo` against a stand-in GitHub, with settings that reach no bucket.
export async function command(t, name, { repo = REPO, answer, env = {}, args = [], node = [] }) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => { requests.push({ method: req.method, url: req.url, body }); req.body = body; answer(req, res); });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const result = await promisify(execFile)(process.execPath, [...node, path.join(repo, 'scripts/cloud-run.mjs'), name, ...args], {
    env: {
      PATH: process.env.PATH, GITHUB_API_URL: url, GITHUB_REPOSITORY: 'owner/repo', GITHUB_REF: 'refs/heads/main',
      B2_BUCKET: 'b', B2_ENDPOINT: url, B2_REGION: 'r', B2_KEY_ID: 'id', B2_APPLICATION_KEY: 'key', SITE_EDITIONS: '/dev/null', ...env,
    },
  }).then(({ stdout }) => ({ failed: false, stdout, stderr: '' }), (error) => ({ failed: true, stdout: error.stdout, stderr: error.stderr }));
  return { ...result, requests };
}
