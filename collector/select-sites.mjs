// Which sites a run takes.
//   new:      queue hosts that are not in the ledger yet, in queue order
//   backfill: ledger hosts that are not complete: the fewest rounds first, so every site has a round before any has a second;
//             within a round, the site with the most page slots left to try (`moreToTry`, unknown counts as many), then the one holding
//             the fewest pages, then the least recently backfilled
// A host in data/site-editions.tsv that was not yet captured from its address there goes before the queue in `new`, and is
// never backfilled before that: its ledger entry points at the other pages.
// Blocklisted, quarantined and already-done-today hosts are skipped in both.
export function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}

// A site not visited since the sitemap was read for its entry may have any number left.
const UNKNOWN_LEFT = 1000;

export const inDomainList = (list, host) => [...list].some((b) => host === b || host.endsWith('.' + b));

// The queue by host: { host, url, sourceAddress }, the last only when the seed step found the site at another address (src/seed-queue-merge.mjs).
function readQueue(lines) {
  const queued = new Map();
  for (const t of lines) {
    let url = t;
    let sourceAddress;
    try { const j = JSON.parse(t); url = j.url || j.home || j.origin || t; ({ sourceAddress } = j); } catch {}
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/\//, '');
    const host = hostOf(url);
    if (host && !queued.has(host)) queued.set(host, { host, url, ...(sourceAddress && { sourceAddress }) });
  }
  return queued;
}

// skip: { blocklist, quarantine, ledger, doneToday, editions }. Returns { sites: [{ host, url, sourceAddress, edition }], skipped };
// `edition` is the address from data/site-editions.tsv the site is captured from.
export function selectSites(lines, skip, { mode, limit, deepen = true }) {
  const editions = skip.editions ?? new Map();
  const isDue = (host) => editions.has(host) && (!editions.get(host).address || skip.ledger[host]?.edition !== editions.get(host).address);
  const queue = readQueue(lines);
  const skipped = { blocked: 0, quarantined: 0, captured: 0, complete: 0, noHome: 0, doneToday: 0 };
  const sites = [];
  const consider = (site, counter) => {
    const { host } = site;
    if (inDomainList(skip.blocklist, host)) { skipped.blocked++; return; }
    if (inDomainList(skip.quarantine, host)) { skipped.quarantined++; return; }
    if (counter) { skipped[counter]++; return; }
    if (skip.doneToday.has(host)) { skipped.doneToday++; return; }
    sites.push(site);
  };
  if (mode === 'new') {
    for (const [host, { address }] of editions) {
      if (sites.length >= limit) break;
      if (address && isDue(host)) consider({ host, url: address, edition: address }, null);
    }
    for (const site of queue.values()) {
      if (sites.length >= limit) break;
      if (editions.get(site.host)?.address) continue;
      consider(site, skip.ledger[site.host] ? 'captured' : null);
    }
  } else if (mode === 'backfill') {
    const rounds = (entry) => entry.backfillRuns ?? 0;
    const toTry = (entry) => entry.moreToTry ?? UNKNOWN_LEFT;
    const held = (entry) => Object.keys(entry.kinds).length;
    // without deepening, the order stays the one a run had before: the least recently backfilled first
    const order = Object.entries(skip.ledger).sort(([, a], [, b]) => (deepen ? rounds(a) - rounds(b) || toTry(b) - toTry(a) || held(a) - held(b) : 0)
      || (a.lastBackfillOn ?? '').localeCompare(b.lastBackfillOn ?? '') || a.capturedOn.localeCompare(b.capturedOn));
    for (const [host, entry] of order) {
      if (sites.length >= limit) break;
      const queued = queue.get(host);
      const url = entry.kinds.home || queued?.url;
      const edition = editions.get(host)?.address;
      consider({ ...queued, host, url, ...(edition && { edition }) }, isDue(host) || entry.complete ? 'complete' : !url ? 'noHome' : null);
    }
  } else throw new Error(`unknown mode: ${mode}`);
  return { sites, skipped };
}
