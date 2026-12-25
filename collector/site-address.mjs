// The address a site is captured from. The weekly seed refresh queues a site as https://<domain>/ (src/seed-queue-merge.mjs),
// and some sites answer only at www.<domain>, or have their Thai pages only at a subdomain such as th.<domain>.
import { isIP } from 'node:net';
import { PAGE_TIME_LIMIT_MS, blockReason, capture, classifyBlock, loadRobots, robotsAllows } from './page-capture.mjs';

// The least share of Thai letters on a Thai page. Of 291 home pages captured outside .th, the foreign ones had at most 0.01 and
// the Thai ones at least 0.12.
const THAI_PAGE_RATIO = 0.1;
// The fewest different links on a public home page. Of 117 subdomains opened from the source list, the back offices and gambling
// lobbies without a login form on screen had at most 22, and the public home pages at least 29.
const PUBLIC_HOME_LINKS = 25;

export const isThaiPage = (page) => (page.thaiRatio ?? 0) >= THAI_PAGE_RATIO;

// Whether a site that opens with this home page belongs in the library. Under .th it does in any language: the English pages of
// a Thai organisation are Thai UI.
export const isThaiSite = (host, homePage) => host.endsWith('.th') || isThaiPage(homePage);

// Returns { home, rules, unanswered }. An error status is an answer, so it never sends the collector to www.
export async function findSiteAddress(home, { tryWww = true, until = Infinity } = {}) {
  const { origin, hostname } = new URL(home);
  const robotsWithin = (address) => loadRobots(address, Math.min(10_000, Math.max(1, until - Date.now())));
  const rules = await robotsWithin(origin);
  if (!rules.unansweredBy) return { home, rules, unanswered: [] };
  const unanswered = [{ host: rules.unansweredBy, error: rules.unavailable }];
  const domainAnswered = rules.unansweredBy !== hostname; // with a redirect to a host that did not
  if (!tryWww || domainAnswered || hostname.startsWith('www.') || isIP(hostname)) return { home, rules, unanswered };

  const www = Object.assign(new URL(home), { hostname: `www.${hostname}` });
  const wwwRules = await robotsWithin(www.origin);
  if (!wwwRules.unansweredBy) return { home: www.href, rules: wwwRules, unanswered: [] };
  return { home, rules, unanswered: [...unanswered, { host: wwwRules.unansweredBy, error: wwwRules.unavailable }] };
}

// The addresses that may hold a site's Thai home page: the one the seed step found it at (`sourceAddress`, when that is neither
// the domain nor www), then th.<domain>.
function thaiAddresses(home, sourceAddress) {
  const domain = new URL(home).hostname.replace(/^www\./, '');
  if (isIP(domain)) return [];
  const addresses = new Set();
  const source = sourceAddress && new URL('/', sourceAddress);
  if (source?.hostname.endsWith(`.${domain}`)) addresses.add(source.href);
  addresses.add(Object.assign(new URL('/', home), { hostname: `th.${domain}` }).href);
  return [...addresses];
}

// Whether an address's subdomain starts with a bare number, such as 24431605434.: an advert campaign. All 12 domains found at one
// among the first 6,000 of the Chrome list were quiz, game, app download or film copy sites. Some answer at every subdomain, at
// th. in machine translation, so for them th. is no sign of a Thai site.
const isAdvertCampaign = (address) => /^\d+\./.test(new URL(address).hostname);

// Why a page is not a site's public Thai home page, or null when it is one.
function whyNotThaiHome(page) {
  if (classifyBlock(page)) return blockReason(page);
  if (!isThaiPage(page)) return 'not in Thai';
  if (page.asksForPassword) return 'a login page';
  const links = new Set(page.links.map((link) => link.href)).size;
  return links < PUBLIC_HOME_LINKS ? `only ${links} links` : null;
}

// Looks for the site's public Thai home page, loading each candidate without a shot. Returns { home, rules, unanswered } for the
// first one that is, as findSiteAddress does. Without one, `home` is missing and `problems` says why for each address.
// `hasTime()` says whether another address may still be opened; without it, a caller keeps its deadline out of this.
export async function findThaiAddress(browser, home, sourceAddress, hasTime = () => true, until = Infinity) {
  if (sourceAddress && isAdvertCampaign(sourceAddress)) return { problems: [`found at an advert, ${new URL(sourceAddress).hostname}`], unanswered: [] };
  const problems = [];
  const unanswered = [];
  for (const address of thaiAddresses(home, sourceAddress)) {
    if (!hasTime()) return { problems, unanswered, outOfTime: true };
    const { origin, hostname } = new URL(address);
    const rules = await loadRobots(origin, Math.min(10_000, Math.max(1, until - Date.now())));
    if (rules.unansweredBy) unanswered.push({ host: rules.unansweredBy, error: rules.unavailable });
    const closed = rules.unavailable ?? (robotsAllows(rules, address) ? null : 'robots.txt disallows the home page');
    const problem = closed ?? whyNotThaiHome(await capture(browser, address, 'desktop', 'home', { linksOnly: true, ...(Number.isFinite(until) && { timeLimitMs: Math.max(1000, Math.min(PAGE_TIME_LIMIT_MS, until - Date.now())) }) }));
    if (!problem) return { home: address, rules, unanswered: [] };
    problems.push(`${hostname}: ${problem}`);
  }
  return { problems, unanswered };
}
