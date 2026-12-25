// The host ledger: one entry per captured host, keyed by host.
//   { capturedOn, out, runId,
//     kinds:    { home: url, fund: url, page-1a2b3c4d: url, not-found: url, ... }   the pages kept, by their unique name
//     layouts:  { name: "hash hash ..." }       the large blocks of each kept page, to tell a new layout from a repeat
//     tried:    [address key]                   pages opened and not wanted (same layout, same address), not opened again
//     addresses: { desktop: [url], mobile: [url] }  where the kept shots ended up after redirects, per size
//     complete: true when no more pages can be captured; closedBy says why: ceiling (30 pages), no-new-layout, no-links,
//               idle (MAX_IDLE_ROUNDS backfills in a row that took nothing)
//     moreToTry: after a visit that read the sitemap, the addresses with a shape not yet opened twice that were left
//     idleRounds: backfills in a row that took no page
//     backfillRuns, lastBackfillOn,            set by backfill runs
//     reopenedOn, earlierBackfillRuns          set when the end of the 3-backfill limit reopened the site
//     edition }                                 the address from data/site-editions.tsv the site was captured from
// Entries written before kinds existed carry only capturedOn, out and runId.
import fs from 'node:fs';
import path from 'node:path';
import { isBlocked } from './page-capture.mjs';

// A site stays open until it is full, has no new layout, or this many backfills in a row took nothing from it
// (a site that is down, or refuses the runner, would otherwise be tried every day for good).
export const MAX_IDLE_ROUNDS = 3;
export const PAGES_PER_SITE = 30;
// the collector's stop reasons (takePages), by the name the ledger keeps
const CLOSED_BY = { ceiling: 'ceiling', 'no new layout': 'no-new-layout', 'no links left': 'no-links' };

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
// `closedBy` is the collector's stop reason when `complete`; `moreToTry` is the count of addresses left to open, when known.
export function entryAfterCapture(previous, { today, out, runId, captured, addresses, layouts = {}, tried = [], complete, closedBy, moreToTry, backfill, edition }) {
  const chosenBy = {
    ...((previous?.layouts || Object.keys(layouts).length) && { layouts: { ...previous?.layouts, ...layouts } }),
    ...((previous?.tried || tried.length) && { tried: [...new Set([...(previous?.tried ?? []), ...tried])] }),
  };
  const kinds = { ...(previous?.kinds ?? {}), ...captured };
  // an entry from before addresses were kept has only the addresses asked for
  const before = (size) => previous?.addresses?.[size] ?? Object.values(previous?.kinds ?? {});
  const kept = addresses && { addresses: { desktop: [...before('desktop'), ...addresses.desktop], mobile: [...before('mobile'), ...addresses.mobile] } };
  const left = moreToTry === undefined ? {} : { moreToTry };
  const whyClosed = CLOSED_BY[closedBy] ?? 'unknown';
  if (!backfill) return { capturedOn: today, out, runId, kinds, ...kept, ...chosenBy, complete, ...(complete && { closedBy: whyClosed }), ...left, ...(edition && { edition }) };
  const backfillRuns = (previous.backfillRuns ?? 0) + 1;
  const idleRounds = Object.keys(captured).length ? 0 : (previous.idleRounds ?? 0) + 1;
  const idle = !complete && idleRounds >= MAX_IDLE_ROUNDS;
  // an open site no longer says why it was closed
  const { closedBy: _, ...open } = previous;
  return { ...open, kinds, ...kept, ...chosenBy, complete: complete || idle, ...((complete || idle) && { closedBy: idle ? 'idle' : whyClosed }), ...left, idleRounds, backfillRuns, lastBackfillOn: today };
}

// Opens, once, the sites the old limit of 3 backfills closed. An entry that is complete and carries no `closedBy` was closed
// before the reason was kept, and has room left. Returns { ledger, reopened }.
export function reopenCappedSites(ledger, today) {
  let reopened = 0;
  const next = {};
  for (const [host, entry] of Object.entries(ledger)) {
    const closedBefore = entry.complete && !entry.closedBy && Object.keys(entry.kinds ?? {}).length < PAGES_PER_SITE;
    if (!closedBefore) { next[host] = entry; continue; }
    reopened++;
    next[host] = { ...entry, complete: false, backfillRuns: 0, idleRounds: 0, earlierBackfillRuns: entry.backfillRuns ?? 0, reopenedOn: today };
  }
  return { ledger: next, reopened };
}
