// The host ledger: one entry per captured host, keyed by host.
//   { capturedOn, out, runId,
//     kinds:    { home: url, fund: url, ... }   the page kinds already captured, with the page taken
//     addresses: { desktop: [url], mobile: [url] }  where the kept shots ended up after redirects, per size
//     complete: true when no more kinds can be captured (nothing left to find, or the backfill gave up)
//     backfillRuns, lastBackfillOn }            set by backfill runs
// Entries written before kinds existed carry only capturedOn, out and runId.
import fs from 'node:fs';
import path from 'node:path';
import { isBlocked } from './page-capture.mjs';

export const MAX_BACKFILL_RUNS = 3;

// The kinds a legacy entry already has, read from the results.json of the folder it was captured in.
// A kind counts when any viewport of it has a good shot. Returns { kind: url }.
export function kindsFromResults(host, results) {
  const kinds = {};
  for (const r of results.results) {
    if (r.site !== host || !['desktop', 'mobile'].includes(r.viewport)) continue;
    if (isBlocked(r) || !['ok', 'clipped'].includes(r.shot)) continue;
    if (!kinds[r.pageKind]) kinds[r.pageKind] = r.url;
  }
  return kinds;
}

// Adds kinds to every entry that has none. Reads each capture folder once. Throws when an old entry
// cannot be read: guessing its kinds would capture pages twice.
export function migrateLedger(ledger, readResults) {
  const resultsByFolder = new Map();
  let migrated = 0;
  const next = {};
  for (const [host, entry] of Object.entries(ledger)) {
    if (entry.kinds) { next[host] = entry; continue; }
    if (!entry.out) throw new Error(`ledger entry for ${host} has no kinds and no capture folder to read them from`);
    if (!resultsByFolder.has(entry.out)) resultsByFolder.set(entry.out, readResults(entry.out));
    const results = resultsByFolder.get(entry.out);
    if (!results) throw new Error(`ledger entry for ${host}: no results.json in ${entry.out}`);
    next[host] = { ...entry, kinds: kindsFromResults(host, results), complete: false };
    migrated++;
  }
  return { ledger: next, migrated };
}

export function readResultsFile(out) {
  try { return JSON.parse(fs.readFileSync(path.join(out, 'results.json'), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

// The ledger entry after a capture or backfill of one host.
// `captured` is { kind: url } for the pages taken this time; `addresses` is where their shots ended up, per size;
// `complete` says nothing more can be taken.
export function entryAfterCapture(previous, { today, out, runId, captured, addresses, complete, backfill }) {
  const kinds = { ...(previous?.kinds ?? {}), ...captured };
  // an entry from before addresses were kept has only the addresses asked for
  const before = (size) => previous?.addresses?.[size] ?? Object.values(previous?.kinds ?? {});
  const kept = addresses && { addresses: { desktop: [...before('desktop'), ...addresses.desktop], mobile: [...before('mobile'), ...addresses.mobile] } };
  if (!backfill) return { capturedOn: today, out, runId, kinds, ...kept, complete };
  const backfillRuns = (previous.backfillRuns ?? 0) + 1;
  return { ...previous, kinds, ...kept, complete: complete || backfillRuns >= MAX_BACKFILL_RUNS, backfillRuns, lastBackfillOn: today };
}
