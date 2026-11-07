// Merges the seed builder's Products into the capture queue (JSON lines: {"url","host","source"}).
//
// Existing lines stay exactly as they are, in the same order. New hosts go on the end, so the collector's
// walk through the queue never reorders. A host that is blocklisted, or already in the queue (www. ignored),
// is not added.
import fs from 'node:fs';
import path from 'node:path';
import { isListed } from './domain-name.mjs';

// The host a queue line points at, the way the collector reads it: JSON with url/home/origin, or a bare URL.
export function queueHost(line) {
  let url = line;
  try {
    const entry = JSON.parse(line);
    url = entry.url || entry.home || entry.origin || line;
  } catch {}
  if (!/^https?:\/\//i.test(url)) url = `https://${url.replace(/^\/\//, '')}`;
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export function mergeIntoQueue({ queueText, products, blocklist }) {
  const known = new Set(queueText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map(queueHost));
  const added = [];
  for (const { domain, source } of products) {
    if (known.has(domain) || isListed(domain, blocklist)) continue;
    known.add(domain);
    added.push({ url: `https://${domain}/`, host: domain, source });
  }
  const base = queueText === '' || queueText.endsWith('\n') ? queueText : `${queueText}\n`;
  return { text: base + added.map((entry) => `${JSON.stringify(entry)}\n`).join(''), added };
}

// Readers see the old file or the new one, never half of it.
export function writeFileAtomically(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.part`;
  const fd = fs.openSync(temp, 'w');
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(temp, file);
}
