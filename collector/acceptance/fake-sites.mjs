// Local sites that say no, for collector proofs. Hosts are told apart by loopback name
// (127.0.0.1, localhost, [::1]) because the ledger is keyed by host without the port.
//   PORT_DENY      → 403 Forbidden
//   PORT_FLAKY     → 503 Service Unavailable
//   PORT_CHALLENGE → 200 with a "verify you are human" page
import http from 'node:http';

const body = (title, text) => `<!doctype html><html><head><title>${title}</title></head><body><p>${text}</p></body></html>`;
const hits = { deny: 0, flaky: 0, challenge: 0 };
function serve(port, name, status, html) {
  const handler = (req, res) => {
    if (req.url !== '/robots.txt') hits[name]++;
    res.writeHead(req.url === '/robots.txt' ? 404 : status, { 'content-type': 'text/html' });
    res.end(html);
    console.log(JSON.stringify({ name, url: req.url, ua: req.headers['user-agent'], hits: hits[name] }));
  };
  // loopback only, both families, so 127.0.0.1, localhost and [::1] all reach it
  http.createServer(handler).listen(port, '127.0.0.1');
  http.createServer(handler).listen(port, '::1');
}
serve(Number(process.env.PORT_DENY), 'deny', 403, body('403 Forbidden', 'Forbidden'));
serve(Number(process.env.PORT_FLAKY), 'flaky', 503, body('Service Unavailable', 'try later'));
serve(Number(process.env.PORT_CHALLENGE), 'challenge', 200, body('Just a moment...', 'Verify you are human by completing the action below. '.repeat(10)));
