// The capture state the scheduled run keeps in the bucket (ADR 0011):
//   state/pointer.json          which set goes with the live library.json
//   state/sets/<id>/…           one set per run: database dump, queue and collector files, and a manifest
// A set is written before the library.json it belongs to, and the pointer after it. A run that dies between the
// two leaves a set newer than the pointer whose manifest names the live library, and the next load adopts it.
// `state` is a storage scoped to state/; `published` is a storage scoped to published/.
import { inDomainList } from './capture-ingest.mjs';
import { md5Of } from './storage.mjs';

export const KEPT_SETS = 14;
export const MAX_LOST_SHARE = 0.02;
export const SET_FILES = { database: 'database.dump', files: 'files.tar.gz', manifest: 'manifest.json' };
const POINTER = 'pointer.json';

export const setIdOf = (date, suffix) => `${date.toISOString().replace(/[-:]|\.\d{3}/g, '')}-${suffix}`;

const json = (value) => Buffer.from(`${JSON.stringify(value, null, 1)}\n`);

async function setIds(state) {
  const ids = new Set();
  for (const { key } of await state.list()) {
    const match = /^sets\/([^/]+)\//.exec(key);
    if (match) ids.add(match[1]);
  }
  return [...ids].sort();
}

export async function readPointer(state) {
  const object = await state.getObject(POINTER);
  return object ? JSON.parse(object.bytes.toString('utf8')) : null;
}

export async function liveLibraryMd5(published) {
  return (await published.head('library.json'))?.etag ?? null;
}

// The set this run must start from, or null before the first handover. Throws when the live library.json was
// written by someone who did not save state here: publishing from older state would remove their entries.
export async function loadState({ state, published }) {
  const pointer = await readPointer(state);
  if (!pointer) return null;
  const live = await liveLibraryMd5(published);
  if (pointer.libraryMd5 === live) return { pointer, libraryMd5: live };
  const newer = (await setIds(state)).filter((id) => id > pointer.set).reverse();
  for (const id of newer) {
    const object = await state.getObject(`sets/${id}/${SET_FILES.manifest}`);
    if (!object) continue;
    const manifest = JSON.parse(object.bytes.toString('utf8'));
    if (manifest.libraryMd5 !== live) continue;
    const recovered = pointerFor(manifest, pointer);
    await state.put(POINTER, json(recovered), 'application/json');
    return { pointer: recovered, libraryMd5: live, recovered: true };
  }
  throw new Error(`the saved state goes with library.json ${pointer.libraryMd5}, but the live one is ${live}. Something else published; nothing was written.`);
}

// The manifest goes last: a set without one was not finished and is never adopted.
export async function saveSet(state, manifest, { database = null, files }) {
  const base = `sets/${manifest.id}`;
  if (database) await state.put(`${base}/${SET_FILES.database}`, database, 'application/octet-stream');
  await state.put(`${base}/${SET_FILES.files}`, files, 'application/gzip');
  await state.put(`${base}/${SET_FILES.manifest}`, json(manifest), 'application/json');
}

function pointerFor(manifest, previous) {
  return {
    set: manifest.id,
    libraryMd5: manifest.libraryMd5,
    publishedAt: manifest.publishedAt,
    seedRefreshedAt: manifest.seedRefreshedAt,
    history: [manifest.id, ...(previous?.history ?? []).filter((id) => id !== manifest.id)].slice(0, KEPT_SETS),
  };
}

export async function movePointer(state, manifest) {
  const pointer = pointerFor(manifest, await readPointer(state));
  await state.put(POINTER, json(pointer), 'application/json');
  return pointer;
}

// Keeps the newest KEPT_SETS sets, and the pointer's own set whatever its age.
export async function pruneSets(state) {
  const pointer = await readPointer(state);
  const old = (await setIds(state)).reverse().slice(KEPT_SETS).filter((id) => id !== pointer?.set);
  for (const { key } of await state.list()) {
    if (old.some((id) => key.startsWith(`sets/${id}/`))) await state.remove(key);
  }
  return old;
}

export const manifestOf = ({ id, libraryMd5, publishedAt, seedRefreshedAt, library }) => ({
  id, libraryMd5, publishedAt, seedRefreshedAt,
  products: library?.products.length ?? 0,
  screens: library?.screens.length ?? 0,
});

export const libraryMd5Of = (bytes) => md5Of(bytes);

// Why `next` must not replace `live`, or null. Entries of blocklisted domains are meant to go and are not counted.
export function lossProblem(live, next, blocklist, maxShare = MAX_LOST_SHARE) {
  if (!live) return null;
  for (const [kind, domainOf] of [['products', (p) => p.domain ?? p.id], ['screens', (s) => s.productId]]) {
    const kept = new Set((next[kind] ?? []).map((entry) => entry.id));
    const before = live[kind] ?? [];
    const lost = before.filter((entry) => !kept.has(entry.id) && !inDomainList(blocklist, String(domainOf(entry)).toLowerCase()));
    if (lost.length > before.length * maxShare) {
      return `${lost.length} of ${before.length} ${kind} would disappear (more than ${maxShare * 100}%), for example ${lost.slice(0, 3).map((e) => e.id).join(', ')}`;
    }
  }
  return null;
}
