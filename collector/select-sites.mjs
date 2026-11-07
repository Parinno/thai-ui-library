// Which sites a run takes.
//   new:      queue hosts that are not in the ledger yet, in queue order
//   backfill: ledger hosts that are not complete, least recently backfilled first
// Blocklisted, quarantined and already-done-today hosts are skipped in both.
export function hostOf(u) {
  try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}

export const inDomainList = (list, host) => [...list].some((b) => host === b || host.endsWith('.' + b));

function queueUrls(lines) {
  const urls = new Map();
  for (const t of lines) {
    let url = t;
    try { const j = JSON.parse(t); url = j.url || j.home || j.origin || t; } catch {}
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url.replace(/^\/\//, '');
    const host = hostOf(url);
    if (host && !urls.has(host)) urls.set(host, url);
  }
  return urls;
}

// skip: { blocklist, quarantine, ledger, doneToday }. Returns { sites: [{ host, url }], skipped }.
export function selectSites(lines, skip, { mode, limit }) {
  const urls = queueUrls(lines);
  const skipped = { blocked: 0, quarantined: 0, captured: 0, complete: 0, noHome: 0, doneToday: 0 };
  const sites = [];
  const consider = (host, url, counter) => {
    if (inDomainList(skip.blocklist, host)) { skipped.blocked++; return; }
    if (inDomainList(skip.quarantine, host)) { skipped.quarantined++; return; }
    if (counter) { skipped[counter]++; return; }
    if (skip.doneToday.has(host)) { skipped.doneToday++; return; }
    sites.push({ host, url });
  };
  if (mode === 'new') {
    for (const [host, url] of urls) {
      if (sites.length >= limit) break;
      consider(host, url, skip.ledger[host] ? 'captured' : null);
    }
  } else if (mode === 'backfill') {
    const order = Object.entries(skip.ledger).sort(([, a], [, b]) => (a.lastBackfillOn ?? '').localeCompare(b.lastBackfillOn ?? '') || a.capturedOn.localeCompare(b.capturedOn));
    for (const [host, entry] of order) {
      if (sites.length >= limit) break;
      const url = entry.kinds.home || urls.get(host);
      consider(host, url, entry.complete ? 'complete' : !url ? 'noHome' : null);
    }
  } else throw new Error(`unknown mode: ${mode}`);
  return { sites, skipped };
}
