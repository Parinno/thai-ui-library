// The names people have read and fixed. A listed name always wins over the rules.
//   data/names/sites.tsv   domain <tab> name
//   data/names/pages.tsv   address <tab> job <tab> the site's own words
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jobNames } from './page-jobs.mjs';

const rows = (text) => text.split('\n').filter((line) => line.trim() !== '' && !line.startsWith('#')).map((line) => line.split('\t'));

export function parseSiteList(text) {
  const sites = new Map();
  for (const [domain, name, ...rest] of rows(text)) {
    if (!name?.trim() || rest.length) throw new Error(`sites.tsv: "${domain}" needs exactly a domain and a name`);
    if (sites.has(domain)) throw new Error(`sites.tsv: "${domain}" is listed twice`);
    sites.set(domain, name.trim());
  }
  return sites;
}

export function parsePageList(text) {
  const known = new Set(jobNames());
  const pages = new Map();
  for (const [url, job, words, ...rest] of rows(text)) {
    if (words === undefined || rest.length) throw new Error(`pages.tsv: "${url}" needs exactly an address, a job and words`);
    if (job && !known.has(job)) throw new Error(`pages.tsv: "${url}" has unknown job "${job}"`);
    if (!job && !words.trim()) throw new Error(`pages.tsv: "${url}" has neither a job nor words`);
    if (pages.has(url)) throw new Error(`pages.tsv: "${url}" is listed twice`);
    pages.set(url, { job, words: words.trim() });
  }
  return pages;
}

const read = (file) => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/names', file), 'utf8');

let lists;
export function nameLists() {
  lists ??= { sites: parseSiteList(read('sites.tsv')), pages: parsePageList(read('pages.tsv')) };
  return lists;
}
