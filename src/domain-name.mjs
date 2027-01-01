// Turns a URL, origin or host into the Product domain: the registrable domain, lowercase.
//   https://e-service.rd.go.th -> rd.go.th
//   https://www.finnomena.com/ -> finnomena.com

import fs from 'node:fs';

// Two-label public suffixes we meet in CrUX Thailand. Anything else is treated as a one-label suffix.
const TWO_LABEL_SUFFIXES = new Set([
  'co.th', 'or.th', 'ac.th', 'go.th', 'in.th', 'mi.th', 'net.th',
  'co.uk', 'com.au', 'co.jp', 'com.sg', 'com.my', 'co.id', 'com.vn', 'com.cn', 'com.hk', 'com.tw', 'co.kr',
]);

export function hostOf(urlOrHost) {
  const text = String(urlOrHost).trim();
  const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  return new URL(url).hostname.toLowerCase().replace(/\.$/, '');
}

export function registrableDomain(urlOrHost) {
  const host = hostOf(urlOrHost);
  if (/^[\d.]+$/.test(host) || !host.includes('.')) return host;
  const labels = host.split('.');
  const keep = TWO_LABEL_SUFFIXES.has(labels.slice(-2).join('.')) ? 3 : 2;
  return labels.slice(-keep).join('.');
}

// True when domain is listed, or is a subdomain of a listed domain. listedDomains is any iterable of domains (a Set or an array).
export function isListed(domain, listedDomains) {
  return [...listedDomains].some((listed) => domain === listed || domain.endsWith(`.${listed}`));
}

// The domains in the list files, lowercase, one per line, with # comments. A file that does not exist adds nothing.
export function loadDomainList(files) {
  const domains = new Set();
  for (const file of files) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const domain = line.replace(/#.*$/, '').trim().toLowerCase();
      if (domain) domains.add(domain);
    }
  }
  return domains;
}

// A queue line is a JSON entry ({url, home or origin, sourceAddress?}) or a bare URL or host. host is '' when no host can be read.
export function queueEntry(line) {
  const text = line.trim();
  let url = text;
  let sourceAddress;
  try {
    const entry = JSON.parse(text);
    url = entry.url || entry.home || entry.origin || text;
    ({ sourceAddress } = entry);
  } catch {}
  if (!/^https?:\/\//i.test(url)) url = `https://${url.replace(/^\/\//, '')}`;
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {}
  return { host, url, ...(sourceAddress && { sourceAddress }) };
}
