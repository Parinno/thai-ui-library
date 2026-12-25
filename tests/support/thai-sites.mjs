// Stand-in Thai sites for tests that run the real collector in Chromium. One server answers for every name under
// .localhost, and each page has a layout of its own, so a visit counts it as new. Records every page it was asked for.
import http from 'node:http';

const SECTIONS = ['qorin', 'velta', 'mesk'];
const lettersOf = (n) => String.fromCharCode(97 + (n % 26)) + String.fromCharCode(97 + Math.floor(n / 26));
const THAI = 'ธนาคารยินดีให้บริการท่านทุกวันทำการผ่านสาขาและศูนย์บริการลูกค้าทั่วประเทศ ';

// The pages of a site: [{ path, id }], `count` of them spread over three sections so no section holds more than the chooser
// counts as items of one kind.
export const pathsOf = (count) => Array.from({ length: count }, (_, id) => ({ id, path: `/${SECTIONS[id % 3]}/${'pq'[id % 2]}${lettersOf(id)}` }));

// `id` -1 is the home page, which links to every page; -2 is the not-found page, which links to the home page. Class names carry the id in letters, so no two pages share a layout.
function pageBody(id, pages) {
  const tag = id === -1 ? 'zz' : id === -2 ? 'nf' : lettersOf(id);
  const blocks = ['a', 'b', 'c', 'd'].map((part) => `<div class="blk${tag}${part}" style="height:320px;border:1px solid #888;margin:8px"><p>${THAI.repeat(4)}</p></div>`);
  const links = id === -2 ? '<li><a href="/">กลับหน้าแรก</a></li>' : id < 0 ? pages.map(({ path, id: n }) => `<li><a href="${path}">หน้าที่ ${lettersOf(n)}</a></li>`).join('') : '';
  return `<!doctype html><html lang="th"><meta charset="utf-8"><title>${id === -1 ? 'หน้าแรก' : `หน้า ${tag}`}</title><h1>หน้า ${tag}</h1>${blocks.join('')}<ul>${links}</ul>`;
}

// hosts: names under .localhost. delayMs: how long each page takes to answer, so overlapping loads are seen as overlapping.
// Returns { origin(host), asked, opened, maxAtOnce, maxPerHost }:
//   asked      [{ host, path, at }] every page request, in order
//   maxAtOnce  most page requests being answered at the same moment, over all hosts
//   maxPerHost the same for the busiest single host
export async function startThaiSites(t, { count = 0, delayMs = 0 } = {}) {
  const pages = pathsOf(count);
  const known = new Map(pages.map((p) => [p.path, p.id]));
  const asked = [];
  const live = { all: 0, perHost: new Map() };
  const seen = { maxAtOnce: 0, maxPerHost: 0 };
  const server = http.createServer((req, res) => {
    const host = (req.headers.host ?? '').split(':')[0];
    const path = req.url.split('?')[0];
    if (path === '/robots.txt') { res.writeHead(200); return res.end('User-agent: *\nAllow: /\n'); }
    const isPage = path === '/' || known.has(path) || path === '/this-page-does-not-exist';
    if (!isPage) { res.writeHead(404); return res.end(); }
    asked.push({ host, path, at: Date.now() });
    live.all++;
    live.perHost.set(host, (live.perHost.get(host) ?? 0) + 1);
    seen.maxAtOnce = Math.max(seen.maxAtOnce, live.all);
    seen.maxPerHost = Math.max(seen.maxPerHost, live.perHost.get(host));
    res.on('close', () => { live.all--; live.perHost.set(host, live.perHost.get(host) - 1); });
    setTimeout(() => {
      // the not-found page is a designed one: it has links, as a real site's does
      const id = path === '/' ? -1 : known.get(path) ?? -2;
      res.writeHead(known.has(path) || path === '/' ? 200 : 404, { 'content-type': 'text/html' });
      res.end(pageBody(id, pages));
    }, delayMs);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  return { pages, asked, seen, origin: (host) => `http://${host}.localhost:${port}` };
}
