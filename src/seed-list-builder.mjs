// Seed list builder (#26): picks the Websites for a run from CrUX Thailand origins plus hand-picked seed clusters.
//
// 1. Drop blocklisted origins, collapse origins to one per domain (best CrUX rank wins), walk them in rank order.
// 2. Probe each origin once. Keep it when the domain is .th or the page is Thai (lang="th", or a mostly Thai title).
// 3. Assign a category (category-rules.mjs). Origins that do not answer, or are 'excluded', are dropped.
// 4. Take up to perCategory from each category, then share the spare slots one at a time between the
//    categories that still have origins, biggest category first, each giving its next best-ranked origin.
// 5. Add seed-cluster entries on top (source 'seed'); they never use quota slots.
//
// A probe that throws (offline, DNS, timeout) is skipped but counted, apart from a probe that answers null ("no
// data"). If nearly every probe throws, the run fails before anything is saved.
//
// onSourceAddress is told the origin of every Thai page found at neither its domain nor www, also for a domain that gets no
// slot: the collector may need it to find the Thai pages of a site queued in an earlier week.
//
// The probe is passed in, so the builder itself never touches the network.
import { CATEGORIES, EXCLUDED, assignCategory } from './category-rules.mjs';
import { registrableDomain, hostOf, isListed } from './domain-name.mjs';
import { thaiRatio } from './thai-ratio.mjs';

export { CATEGORIES };

const THAI_TITLE_RATIO = 0.3;
// The run fails when at least this share of probes threw, once at least this many have been tried, so one flaky
// host in a small run does not stop it.
const PROBE_ERROR_LIMIT = 0.9;
const MIN_PROBES_BEFORE_ERROR_LIMIT = 50;

// CrUX top-list CSV: "origin,rank" header, one origin per line, file ordered by rank bucket.
export function parseCruxCsv(text) {
  return text.split(/\r?\n/).slice(1).map((line) => line.trim()).filter(Boolean).map((line) => {
    const [origin, rank] = line.split(',');
    return { origin, rank: Number(rank) };
  });
}

// One domain per line; '#' starts a comment.
export function parseDomainList(text) {
  return text.split(/\r?\n/).map((line) => line.replace(/#.*/, '').trim()).filter(Boolean).map(registrableDomain);
}

// "domain  Category" per line; '#' starts a comment.
export function parseCategoryOverrides(text) {
  const overrides = {};
  for (const line of text.split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim()).filter(Boolean)) {
    const [domain, ...rest] = line.split(/\s+/);
    overrides[registrableDomain(domain)] = checkCategory(rest.join(' '), `override for ${domain}`, true);
  }
  return overrides;
}

// JSON lines: {"domain"|"host"|"url", "category"?, "name"?, "cluster"?}
export function parseSeedEntries(text) {
  return text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#')).map((line) => JSON.parse(line));
}

function checkCategory(category, where, allowExcluded = false) {
  if (CATEGORIES.includes(category) || (allowExcluded && category === EXCLUDED)) return category;
  throw new Error(`unknown category "${category}" in ${where}; expected one of: ${CATEGORIES.join(', ')}`);
}

const isThaiPage = (host, page) =>
  host.endsWith('.th')
  || /^th\b/.test(page.lang || '')
  || (thaiRatio([page.title, page.description].filter(Boolean).join(' ')) ?? 0) >= THAI_TITLE_RATIO;

// Runs `work` on each item, `limit` at a time, and yields the answers in the items' order. The next item starts as soon as
// any running one ends. In fixed groups, each group would take as long as its slowest site.
async function* inOrder(items, limit, work) {
  const started = [];
  let stopped = false;
  const startNext = () => {
    if (!stopped && started.length < items.length) started.push(work(items[started.length]).finally(startNext));
  };
  for (let n = 0; n < limit; n++) startNext();
  try {
    for (let n = 0; n < items.length; n++) yield await started[n];
  } finally {
    stopped = true;
  }
}

export async function buildSeedList({
  cruxOrigins,
  probe,
  seedEntries = [],
  blocklist = [],
  overrides = {},
  perCategory = 40,
  total = 500,
  concurrency = 16,
  scanLimit = Infinity,
  onProgress = () => {},
  onSourceAddress = () => {},
}) {
  const seeds = new Map();
  for (const entry of seedEntries) {
    const domain = registrableDomain(entry.domain || entry.host || entry.url);
    if (isListed(domain, blocklist) || seeds.has(domain)) continue;
    seeds.set(domain, entry);
  }

  // Best-ranked origin per domain, in rank order (file order breaks ties).
  const ranked = cruxOrigins.map((row, index) => ({ ...row, index })).sort((a, b) => a.rank - b.rank || a.index - b.index);
  const origins = new Map();
  for (const row of ranked) {
    const domain = registrableDomain(row.origin);
    if (!origins.has(domain) && !isListed(domain, blocklist)) origins.set(domain, row);
  }

  const probeStats = { tried: 0, errors: 0, sampleError: null };
  const tryProbe = async (origin) => {
    try {
      return await probe(origin);
    } catch (error) {
      probeStats.errors++;
      probeStats.sampleError ??= `${origin}: ${error.message}`;
      return null;
    } finally {
      probeStats.tried++; // once it has ended: one still under way would hide a network that is down
    }
  };
  const failIfProbesAreDown = () => {
    if (probeStats.tried < MIN_PROBES_BEFORE_ERROR_LIMIT || probeStats.errors / probeStats.tried < PROBE_ERROR_LIMIT) return;
    throw new Error(`${probeStats.errors} of ${probeStats.tried} probes failed, so nothing was saved; is the network offline? Sample: ${probeStats.sampleError}`);
  };

  const buckets = new Map(CATEGORIES.map((category) => [category, []]));
  const quotaFull = () => CATEGORIES.every((category) => buckets.get(category).length >= perCategory)
    && [...buckets.values()].reduce((n, list) => n + list.length, 0) >= total;
  const addPage = (domain, row, page) => {
    if (!page || !isThaiPage(hostOf(row.origin), page)) return;
    const category = assignCategory({ domain, ...page }, overrides);
    if (category === EXCLUDED) return;
    if (hostOf(row.origin).replace(/^www\./, '') !== domain) onSourceAddress({ domain, sourceAddress: row.origin });
    buckets.get(checkCategory(category, `rules for ${domain}`)).push({
      domain, name: page.siteName || domain, category, kinds: ['website'], source: 'crux', cruxRank: row.rank,
    });
  };
  const toScan = [...origins].filter(([domain]) => !seeds.has(domain)).slice(0, scanLimit);

  let scanned = 0;
  for await (const page of inOrder(toScan, concurrency, ([, row]) => tryProbe(row.origin))) {
    const [domain, row] = toScan[scanned++];
    addPage(domain, row, page);
    failIfProbesAreDown();
    onProgress({ scanned, of: toScan.length, probeErrors: probeStats.errors });
    if (quotaFull()) break;
  }

  const picked = [];
  for (const list of buckets.values()) picked.push(...list.splice(0, perCategory));
  const biggestFirst = CATEGORIES.map((category) => buckets.get(category)).filter((list) => list.length)
    .sort((a, b) => b.length - a.length);
  while (picked.length < total && biggestFirst.some((list) => list.length)) {
    for (const list of biggestFirst) if (list.length && picked.length < total) picked.push(list.shift());
  }

  for (const [domain, entry] of seeds) {
    let category = entry.category ? checkCategory(entry.category, `seed entry for ${domain}`) : null;
    let name = entry.name;
    if (!category) {
      const page = (await tryProbe(`https://${domain}`)) || {};
      category = assignCategory({ domain, ...page }, overrides);
      if (category === EXCLUDED) category = 'Other'; // hand-picked, so keep it
      name ||= page.siteName;
    }
    picked.push({
      domain, name: name || domain, category, kinds: ['website'], source: 'seed', cruxRank: origins.get(domain)?.rank ?? null,
    });
  }
  return picked;
}
