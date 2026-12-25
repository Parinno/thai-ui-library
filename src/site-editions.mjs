// Reads data/site-editions.tsv: Map of domain -> { address, keepOld }. `address` is null for a site that is only hidden.
// A missing file or a line that says neither hide nor keep throws: skipping it would list the wrong pages again.
import fs from 'node:fs';

export function loadSiteEditions(file) {
  const editions = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [domain, old, address] = line.trim().split(/\s+/);
    if (!['hide', 'keep'].includes(old) || (old === 'keep' && !address)) throw new Error(`${file}: cannot read "${line}"`);
    editions.set(domain.toLowerCase(), { address: address ? new URL(address).href : null, keepOld: old === 'keep' });
  }
  return editions;
}
