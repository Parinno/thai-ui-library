// Tells a site that failed from a computer that could not reach it, so only the site's own failures become strikes.
import { Resolver } from 'node:dns/promises';

// Two operators that do not filter names: a filtering one, such as 9.9.9.9, answers "no such name" for sites it blocks.
const PUBLIC_DNS = (process.env.PUBLIC_DNS || '1.1.1.1,8.8.8.8').split(',');
const LOOKUP_FAILED = /\b(ENOTFOUND|EAI_[A-Z]+)\b|net::ERR_(NAME|DNS)_/;
const DNS_SILENT = new Set(['ETIMEOUT', 'ECONNREFUSED', 'EREFUSED']);

// 'found', 'not found', or 'silent' when no public server answered.
async function askPublicDns(host) {
  const resolver = new Resolver({ timeout: 3000, tries: 2 });
  resolver.setServers(PUBLIC_DNS);
  const ask = (type) => resolver.resolve(host, type).then(() => 'found', (e) => (DNS_SILENT.has(e.code) ? 'silent' : 'not found'));
  const ipv4 = await ask('A');
  return ipv4 === 'not found' ? ask('AAAA') : ipv4;
}

// host: the host that gave no answer; error: what the failed request said. Returns why this computer is at fault, or null
// when the site is. Whether public DNS answers also shows whether the connection works, so a server that refuses or drops
// us is the site's fault. The error code cannot show that: without IPv6, a dead site with both addresses says ENETUNREACH.
export async function ownSideFault(host, error) {
  const answer = await askPublicDns(host);
  if (answer === 'silent') return 'this computer could not reach public DNS';
  if (answer === 'found' && LOOKUP_FAILED.test(error)) return `public DNS finds ${host}`;
  return null;
}
