// Finds a Product's icon from its website. Polite, like the collector: robots.txt is honoured (its loader and rules
// are the collector's own), the collector's user agent is used, every request has a timeout, and requests to a site
// are spaced out. A 401, 403 or 429 on the home page stops the search: the site said no.
// Returns { png, width, height, source, sourceUrl } or throws IconFetchError with kind 'blocked' | 'none-found' | 'unreachable'.
import { loadRobots, robotsAllows } from '../collector/page-capture.mjs';
import { DESKTOP_UA } from './capture-rules.mjs';
import { faviconCandidate, MIN_GOOD_SIZE, readHeadLinks, readManifestIcons } from './icon-picker.mjs';
import { IconUnusableError, normalizeIcon } from './icon-normalizer.mjs';

const REQUEST_TIMEOUT_MS = 15_000;
const PAUSE_BETWEEN_REQUESTS_MS = 1000;
const MAX_HTML_BYTES = 512 * 1024;
const MAX_ICON_BYTES = 2 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 256 * 1024;
const MAX_ICON_DOWNLOADS = 8;
const SITE_SAID_NO = [401, 403, 429];

export class IconFetchError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'IconFetchError';
    this.kind = kind;
  }
}

class Declined extends Error {}

async function readLimited(response, maxBytes) {
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  return Buffer.concat(chunks).subarray(0, maxBytes);
}

export function createIconFetcher({ fetchImpl = fetch, pauseMs = PAUSE_BETWEEN_REQUESTS_MS } = {}) {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  return async function fetchProductIcon(homeUrl) {
    const robotsByOrigin = new Map();
    let requests = 0;

    async function allowedByRobots(url) {
      const { origin } = new URL(url);
      if (!robotsByOrigin.has(origin)) robotsByOrigin.set(origin, await loadRobots(origin));
      return robotsAllows(robotsByOrigin.get(origin), url);
    }

    // One polite GET. Throws Declined (not allowed or not wanted) or IconFetchError('unreachable').
    async function get(url, accept, maxBytes) {
      if (!(await allowedByRobots(url))) throw new Declined(`robots.txt disallows ${new URL(url).pathname}`);
      if (requests++) await sleep(pauseMs);
      let response;
      try {
        response = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), headers: { 'user-agent': DESKTOP_UA, accept } });
      } catch (error) {
        throw new IconFetchError('unreachable', `${new URL(url).host}: ${error.cause?.code ?? error.message}`);
      }
      if (!response.ok) {
        await response.body?.cancel();
        if (SITE_SAID_NO.includes(response.status)) throw new IconFetchError('blocked', `${new URL(url).host} answered ${response.status}`);
        throw new Declined(`answered ${response.status}`);
      }
      try {
        return { url: response.url || url, type: response.headers.get('content-type') || '', bytes: await readLimited(response, maxBytes) };
      } catch (error) {
        throw new IconFetchError('unreachable', `${new URL(url).host}: ${error.cause?.code ?? error.message}`);
      }
    }

    const notes = [];
    let best = null;
    let downloads = 0;

    // Walks candidates in order. -> true once one is good enough; keeps the largest smaller one in `best`.
    async function tryCandidates(candidates) {
      for (const candidate of candidates) {
        if (downloads >= MAX_ICON_DOWNLOADS) return false;
        downloads++;
        try {
          const file = await get(candidate.url, 'image/*,*/*;q=0.5', MAX_ICON_BYTES);
          const icon = await normalizeIcon(file.bytes);
          const found = { ...icon, source: candidate.source, sourceUrl: candidate.url };
          if (icon.wasSvg || Math.max(icon.width, icon.height) >= MIN_GOOD_SIZE) {
            best = found;
            return true;
          }
          if (!best || Math.max(icon.width, icon.height) > Math.max(best.width, best.height)) best = found;
        } catch (error) {
          if (!(error instanceof Declined || error instanceof IconUnusableError || error instanceof IconFetchError)) throw error;
          notes.push(`${candidate.source}: ${error.message}`);
        }
      }
      return false;
    }

    const finish = () => {
      if (best) return best;
      throw new IconFetchError('none-found', notes.length ? `no usable icon (${notes.join('; ')})` : 'no icon found');
    };

    let page = null;
    try {
      page = await get(homeUrl, 'text/html,application/xhtml+xml', MAX_HTML_BYTES);
    } catch (error) {
      if (error instanceof IconFetchError && error.kind === 'blocked') throw error;
      if (error instanceof IconFetchError) notes.push(error.message);
      else notes.push(`home page: ${error.message}`);
    }

    const { origin } = new URL(page?.url ?? homeUrl);
    let manifestUrl = null;
    if (page) {
      const links = readHeadLinks(page.bytes.toString('utf8'), page.url);
      manifestUrl = links.manifestUrl;
      if (await tryCandidates(links.icons)) return finish();
    }
    if (manifestUrl) {
      try {
        const manifest = await get(manifestUrl, 'application/manifest+json,application/json', MAX_MANIFEST_BYTES);
        if (await tryCandidates(readManifestIcons(JSON.parse(manifest.bytes.toString('utf8')), manifest.url))) return finish();
      } catch (error) {
        if (error instanceof IconFetchError && error.kind === 'blocked') throw error;
        if (!(error instanceof Declined || error instanceof IconFetchError || error instanceof SyntaxError)) throw error;
        notes.push(`manifest: ${error.message}`);
      }
    }
    await tryCandidates([faviconCandidate(origin)]);
    return finish();
  };
}
