// Reads a home page's <head> and a web manifest for icon candidates. Pure: no network.
// Order of preference: apple-touch-icon (largest), <link rel=icon> (SVG, then largest), the manifest's icons (SVG, then
// largest), then /favicon.ico. The fetcher walks them in this order and stops at the first one that is at least MIN_GOOD_SIZE.
export const MIN_GOOD_SIZE = 128;
export const SOURCES = ['apple-touch-icon', 'link-icon', 'manifest', 'favicon.ico'];

const decodeEntities = (text) => text.replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function attributesOf(tag) {
  const attributes = {};
  for (const match of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    attributes[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4]);
  }
  return attributes;
}

// "16x16 32x32" -> 32; "any" -> Infinity (scalable); missing -> null
export function largestDeclaredSize(sizes) {
  if (!sizes) return null;
  const tokens = sizes.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.includes('any')) return Infinity;
  const edges = tokens.map((token) => token.match(/^(\d+)x(\d+)$/)).filter(Boolean).map((m) => Math.max(Number(m[1]), Number(m[2])));
  return edges.length ? Math.max(...edges) : null;
}

const isSvg = (href, type) => /svg/i.test(type || '') || /\.svg(?:[?#]|$)/i.test(href);

function resolveUrl(href, base) {
  try {
    const url = new URL(href, base);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

// SVG first (it scales), then the largest declared size; icons with no declared size come last.
const byPreference = (a, b) => (b.svg - a.svg) || ((b.size ?? 0) - (a.size ?? 0));

function dedupe(candidates) {
  const seen = new Set();
  return candidates.filter((candidate) => !seen.has(candidate.url) && seen.add(candidate.url));
}

// -> { icons: [{ url, source, size, svg }] in preference order, manifestUrl: string | null }
export function readHeadLinks(html, pageUrl) {
  const head = html.match(/<head\b[\s\S]*?<\/head>/i)?.[0] ?? html;
  const base = resolveUrl(attributesOf(head.match(/<base\b[^>]*>/i)?.[0] ?? '').href ?? '', pageUrl) ?? pageUrl;
  const apple = [];
  const icons = [];
  let manifestUrl = null;
  for (const tag of head.match(/<link\b[^>]*>/gi) ?? []) {
    const { rel = '', href, sizes, type } = attributesOf(tag);
    if (!href) continue;
    const url = resolveUrl(href, base);
    if (!url) continue;
    const tokens = rel.toLowerCase().split(/\s+/);
    if (tokens.includes('manifest')) manifestUrl ??= url;
    else if (tokens.some((token) => token.startsWith('apple-touch-icon'))) apple.push({ url, source: 'apple-touch-icon', size: largestDeclaredSize(sizes), svg: isSvg(href, type) });
    else if (tokens.includes('icon')) icons.push({ url, source: 'link-icon', size: isSvg(href, type) ? Infinity : largestDeclaredSize(sizes), svg: isSvg(href, type) });
  }
  // Apple icons are raster, so the largest wins; the others put SVG first.
  apple.sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
  icons.sort(byPreference);
  return { icons: dedupe([...apple, ...icons]), manifestUrl };
}

export function readManifestIcons(manifestJson, manifestUrl) {
  const found = [];
  for (const icon of Array.isArray(manifestJson?.icons) ? manifestJson.icons : []) {
    if (typeof icon?.src !== 'string') continue;
    const url = resolveUrl(icon.src, manifestUrl);
    if (!url) continue;
    const svg = isSvg(icon.src, icon.type);
    found.push({ url, source: 'manifest', size: svg ? Infinity : largestDeclaredSize(icon.sizes), svg });
  }
  return dedupe(found.sort(byPreference));
}

export const faviconCandidate = (origin) => ({ url: `${origin}/favicon.ico`, source: 'favicon.ico', size: null, svg: false });
