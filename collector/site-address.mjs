// The address a site is captured from. The weekly seed refresh queues a site as https://<domain>/ (src/seed-queue-merge.mjs),
// and some sites answer only at www.<domain>.
import { isIP } from 'node:net';
import { loadRobots } from './page-capture.mjs';

// Returns { home, rules, unanswered }. `home` is the queue's address, or the same page on www when the domain itself gave no
// answer and www did; `rules` are the robots.txt rules of that address. `unanswered` lists { host, error } for every host that
// gave no answer, and is empty when the site answered. An error status is an answer, so it never sends the collector to www.
export async function findSiteAddress(home) {
  const { origin, hostname } = new URL(home);
  const rules = await loadRobots(origin);
  if (!rules.unansweredBy) return { home, rules, unanswered: [] };
  const unanswered = [{ host: rules.unansweredBy, error: rules.unavailable }];
  const domainAnswered = rules.unansweredBy !== hostname; // with a redirect to a host that did not
  if (domainAnswered || hostname.startsWith('www.') || isIP(hostname)) return { home, rules, unanswered };

  const www = Object.assign(new URL(home), { hostname: `www.${hostname}` });
  const wwwRules = await loadRobots(www.origin);
  if (!wwwRules.unansweredBy) return { home: www.href, rules: wwwRules, unanswered: [] };
  return { home, rules, unanswered: [...unanswered, { host: wwwRules.unansweredBy, error: wwwRules.unavailable }] };
}
