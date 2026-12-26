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
function pageBody(id, pages, extraLinks = []) {
  const tag = id === -1 ? 'zz' : id === -2 ? 'nf' : lettersOf(id);
  const blocks = ['a', 'b', 'c', 'd'].map((part) => `<div class="blk${tag}${part}" style="height:320px;border:1px solid #888;margin:8px"><p>${THAI.repeat(4)}</p></div>`);
  const links = id === -2 ? '<li><a href="/">กลับหน้าแรก</a></li>' : id < 0 ? [...extraLinks, ...pages.map(({ path, id: n }) => ({ href: path, text: `หน้าที่ ${lettersOf(n)}` }))].map(({ href, text }) => `<li><a href="${href}">${text}</a></li>`).join('') : '';
  return `<!doctype html><html lang="th"><meta charset="utf-8"><title>${id === -1 ? 'หน้าแรก' : `หน้า ${tag}`}</title><h1>หน้า ${tag}</h1>${blocks.join('')}<ul>${links}</ul>`;
}

// Two pages a visit must never keep. One draws nothing: its words are white on white, so it is not thin and is shot.
// The other is the error screen Next.js puts in place of a page (marked on <html>), with enough words that only that mark
// turns it away. Each has a layout no other page has, so it is not dropped as a repeat before those rules are reached.
export const BLANK_PATH = '/velta/blank';
export const ERROR_PATH = '/mesk/oops';
const BAD_PAGES = new Map([
  [BLANK_PATH, `<!doctype html><html lang="th"><meta charset="utf-8"><title>หน้าว่าง</title><body style="margin:0;background:#fff"><div class="sheet" style="color:#fff;height:1600px"><p>${THAI.repeat(12)}</p></div>`],
  [ERROR_PATH, `<!doctype html><html lang="th" id="__next_error__"><meta charset="utf-8"><title>หน้าผิดพลาด</title><p>${THAI.repeat(4)}</p><h2>Application error: a client-side exception has occurred (see the browser console for more information).</h2>`],
]);

// hosts: names under .localhost. delayMs: how long each page takes to answer, so overlapping loads are seen as overlapping.
// Returns { origin(host), asked, opened, maxAtOnce, maxPerHost }:
//   asked      [{ host, path, at, done }] every page request, in order: when it came and when its answer was sent
//   maxAtOnce  most page requests being answered at the same moment, over all hosts
//   maxPerHost the same for the busiest single host
// extraLinks: [{ href, text }] the home page links to first, such as a link named like a page kind.
// refuseHosts: names that answer 403 to every page. hangHosts: names whose pages are never answered. thinOnMobile: pages answer a phone with a near-empty page, so only the desktop shot is good.
// badPages: the home page also links to BLANK_PATH and ERROR_PATH, which answer 200.
export async function startThaiSites(t, { count = 0, delayMs = 0, extraLinks = [], refuseHosts = [], hangHosts = [], thinOnMobile = false, badPages = false } = {}) {
  const pages = pathsOf(count);
  const known = new Map(pages.map((p) => [p.path, p.id]));
  const bad = badPages ? BAD_PAGES : new Map();
  const homeLinks = [...extraLinks, ...[...bad.keys()].map((href) => ({ href, text: href === BLANK_PATH ? 'หน้าว่าง' : 'หน้าผิดพลาด' }))];
  const asked = [];
  const live = { all: 0, perHost: new Map() };
  const seen = { maxAtOnce: 0, maxPerHost: 0 };
  const server = http.createServer((req, res) => {
    const host = (req.headers.host ?? '').split(':')[0];
    const path = req.url.split('?')[0];
    if (path === '/robots.txt') { res.writeHead(200); return res.end('User-agent: *\nAllow: /\n'); }
    if (refuseHosts.some((name) => host === `${name}.localhost`)) { asked.push({ host, path, at: Date.now(), done: Date.now() }); res.writeHead(403, { 'content-type': 'text/html' }); return res.end('<title>Forbidden</title>'); }
    if (hangHosts.some((name) => host === `${name}.localhost`)) { asked.push({ host, path, at: Date.now(), done: null }); return; }
    const isPage = path === '/' || known.has(path) || bad.has(path) || path === '/this-page-does-not-exist';
    if (!isPage) { res.writeHead(404); return res.end(); }
    const request = { host, path, at: Date.now(), done: null };
    asked.push(request);
    res.on('finish', () => { request.done = Date.now(); });
    live.all++;
    live.perHost.set(host, (live.perHost.get(host) ?? 0) + 1);
    seen.maxAtOnce = Math.max(seen.maxAtOnce, live.all);
    seen.maxPerHost = Math.max(seen.maxPerHost, live.perHost.get(host));
    res.on('close', () => { live.all--; live.perHost.set(host, live.perHost.get(host) - 1); });
    setTimeout(() => {
      // the not-found page is a designed one: it has links, as a real site's does
      const id = path === '/' ? -1 : known.get(path) ?? -2;
      res.writeHead(known.has(path) || bad.has(path) || path === '/' ? 200 : 404, { 'content-type': 'text/html' });
      res.end(bad.get(path) ?? (thinOnMobile && /Mobile/.test(req.headers['user-agent'] ?? '') && path !== '/' ? '<!doctype html><title>x</title><p>x</p>' : pageBody(id, pages, homeLinks)));
    }, delayMs);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  return { pages, asked, seen, origin: (host) => `http://${host}.localhost:${port}` };
}
