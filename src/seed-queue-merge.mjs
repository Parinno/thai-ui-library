// Merges the seed builder's Products into the capture queue (JSON lines: {"url","host","source","sourceAddress"?}).
//
// Existing lines stay in the same order, and nothing in them changes but sourceAddress, when the refresh found one. New hosts
// go on the end, so the collector's walk through the queue never reorders. A host that is blocklisted, or already in the
// queue (www. ignored), is not added.
import { isListed, queueEntry } from './domain-name.mjs';

export { writeFileAtomically } from './json-file.mjs';

// Gives a queue line the address the seed step found its site at. A bare URL has no room for one.
function withSourceAddress(line, sourceAddress) {
  if (!sourceAddress || !line.trim().startsWith('{')) return line;
  const entry = JSON.parse(line);
  return entry.sourceAddress === sourceAddress ? line : JSON.stringify({ ...entry, sourceAddress });
}

export function mergeIntoQueue({ queueText, products, sourceAddresses = [], blocklist }) {
  const addressOf = new Map(sourceAddresses.map(({ domain, sourceAddress }) => [domain, sourceAddress]));
  const known = new Set();
  let readdressed = 0;
  const lines = queueText.split('\n').map((line) => {
    if (!line.trim() || line.trim().startsWith('#')) return line;
    const host = queueEntry(line).host;
    known.add(host);
    const next = withSourceAddress(line, addressOf.get(host));
    if (next !== line) readdressed++;
    return next;
  });
  const added = [];
  for (const { domain, source } of products) {
    if (known.has(domain) || isListed(domain, blocklist)) continue;
    known.add(domain);
    const sourceAddress = addressOf.get(domain);
    added.push({ url: `https://${domain}/`, host: domain, source, ...(sourceAddress && { sourceAddress }) });
  }
  const base = lines.join('\n');
  const newline = base === '' || base.endsWith('\n') ? '' : '\n';
  return { text: base + newline + added.map((entry) => `${JSON.stringify(entry)}\n`).join(''), added, readdressed };
}
