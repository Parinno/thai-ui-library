// Per-site capture config (#16, ADR 0003): one YAML file per Website domain, <dir>/<domain>.yaml.
// The run writes an empty stub when a Website has none and never overwrites an existing file.
// An operator fixes one broken Website by editing its file; unknown keys fail loudly.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

export const MAX_EXTRA_URLS = 2; // home + 2 = at most 3 Pages per Website (ADR 0003)

const isHttpUrl = (value) => typeof value === 'string' && /^https?:\/\/[^/\s]+/i.test(value);
const isSelectorList = (value) => Array.isArray(value) && value.every((s) => typeof s === 'string' && s.trim());

// Each key: [check, what the value must be].
const KEYS = {
  startUrl: [isHttpUrl, 'an http(s) URL'],
  extraUrls: [(v) => Array.isArray(v) && v.length <= MAX_EXTRA_URLS && v.every(isHttpUrl), `a list of at most ${MAX_EXTRA_URLS} http(s) URLs`],
  consentSelectors: [isSelectorList, 'a list of CSS selectors'],
  hideFixed: [isSelectorList, 'a list of CSS selectors'],
  scrollContainer: [(v) => typeof v === 'string' && v.trim() !== '', 'a CSS selector'],
  skip: [(v) => typeof v === 'boolean', 'true or false'],
  notes: [(v) => typeof v === 'string', 'text'],
};

export class SiteConfigError extends Error {
  constructor(file, message) {
    super(`${file}: ${message}`);
    this.file = file;
  }
}

function stubFor(domain) {
  return [
    `# ${domain}: capture overrides. Leave empty unless capture fails or picks badly here.`,
    '# Keys: startUrl, extraUrls, consentSelectors, hideFixed, scrollContainer, skip, notes',
    '',
  ].join('\n');
}

// Returns { file, config }. Throws SiteConfigError for a file that can't be used.
export function loadSiteConfig(dir, domain) {
  const file = path.join(dir, `${domain}.yaml`);
  fs.mkdirSync(dir, { recursive: true });
  try {
    fs.writeFileSync(file, stubFor(domain), { flag: 'wx' }); // 'wx' fails if the file exists
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }

  let parsed;
  try {
    parsed = YAML.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new SiteConfigError(file, `not valid YAML (${error.message.split('\n')[0]})`);
  }
  if (parsed == null) return { file, config: {} };
  if (typeof parsed !== 'object' || Array.isArray(parsed)) throw new SiteConfigError(file, 'must be a mapping of keys to values');

  for (const [key, value] of Object.entries(parsed)) {
    if (!KEYS[key]) throw new SiteConfigError(file, `unknown key "${key}" (allowed: ${Object.keys(KEYS).join(', ')})`);
    const [check, expected] = KEYS[key];
    if (!check(value)) throw new SiteConfigError(file, `"${key}" must be ${expected}`);
  }
  return { file, config: parsed };
}
