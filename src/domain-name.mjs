// Turns a URL, origin or host into the Product domain: the registrable domain, lowercase.
//   https://e-service.rd.go.th -> rd.go.th
//   https://www.finnomena.com/ -> finnomena.com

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

// True when domain is listed, or is a subdomain of a listed domain.
export function isListed(domain, listedDomains) {
  return listedDomains.some((listed) => domain === listed || domain.endsWith(`.${listed}`));
}
