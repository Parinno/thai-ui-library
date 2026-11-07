// Probe fetch: one GET of an origin's home page, read for language and category signals.
// Answers { lang, title, keywords, description, siteName }, or null when the origin answers but not with HTML.
// A network failure (offline, DNS, timeout) throws, so the caller can tell it from "no data".
const MAX_BYTES = 256 * 1024;

export function createHttpProbe({ timeoutMs = 10_000, userAgent = 'Mozilla/5.0 (compatible; thai-ui-library seed builder)' } = {}) {
  return async function probe(origin) {
    const response = await fetch(origin, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'user-agent': userAgent, accept: 'text/html' },
    });
    if (!response.ok || !/html/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel();
      return null;
    }
    return readPageSignals(await readHead(response));
  };
}

async function readHead(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let html = '';
  let bytes = 0;
  while (bytes < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    html += decoder.decode(value, { stream: true });
    if (/<\/head>/i.test(html)) break;
  }
  await reader.cancel().catch(() => {});
  return html;
}

const decodeEntities = (text) => text
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&');
const clean = (text) => decodeEntities(text || '').replace(/\s+/g, ' ').trim();

function metaContent(html, attribute, name) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = tag.match(new RegExp(`\\b${attribute}\\s*=\\s*["']([^"']*)["']`, 'i'));
    if (key && key[1].toLowerCase() === name) return clean(tag.match(/\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i)?.slice(1).find((v) => v !== undefined));
  }
  return '';
}

export function readPageSignals(html) {
  return {
    lang: clean(html.match(/<html\b[^>]*\blang\s*=\s*["']?([\w-]+)/i)?.[1]).toLowerCase(),
    title: clean(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]),
    keywords: metaContent(html, 'name', 'keywords'),
    description: metaContent(html, 'name', 'description'),
    siteName: metaContent(html, 'property', 'og:site_name'),
  };
}
