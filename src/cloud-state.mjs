// The capture state the scheduled run keeps in the bucket (ADR 0011):
//   state/pointer.json          which set goes with the live library.json
//   state/sets/<id>/…           one set per run: database dump, queue and collector files, and a manifest
// A set is written before the library.json it belongs to, and the pointer after it. A run that dies between the
// two leaves a set newer than the pointer whose manifest names the live library, and the next load adopts it.
// `state` is a storage scoped to state/; `published` is a storage scoped to published/.
import { inDomainList } from './capture-ingest.mjs';
import { FREE_TIER_LIMIT_BYTES } from './cloud-gates.mjs';
import { uploadPublishedStore } from './published-store-upload.mjs';
import { md5Of } from './storage.mjs';
import { MACHINE, WORKFLOW, WRITER_KEY, assertWriter } from './writer.mjs';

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
// `repair` false leaves a lagging pointer as it is, for a caller that only reads.
export async function loadState({ state, published, repair = true, unclaimed = MACHINE }) {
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
    if (repair) {
      await assertWriter(published, WORKFLOW, unclaimed);
      await state.put(POINTER, json(recovered), 'application/json');
    }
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

// Writes what a run produced: images, the state set, library.json, the pointer. Nothing is written once the live
// library.json is no longer `libraryMd5`, the one the run started from, or `writer` is no longer the side allowed to
// write (src/writer.mjs). Both are read again right before library.json and the pointer.
export async function commitRun({ state, published, libraryMd5, manifest, database = null, files, storeDir = null, limitBytes = FREE_TIER_LIMIT_BYTES, writer = WORKFLOW, unclaimed = MACHINE }) {
  const allowed = () => assertWriter(published, writer, unclaimed);
  const unchanged = async () => {
    await allowed();
    if ((await liveLibraryMd5(published)) !== libraryMd5) throw new Error('library.json changed while this run was working; it was left as it is');
  };
  const stateBytes = (database?.length ?? 0) + files.length + json(manifest).length + json(pointerFor(manifest, await readPointer(state))).length;
  const save = async () => {
    await unchanged();
    await saveSet(state, manifest, { database, files });
    await unchanged();
  };
  await unchanged();
  let uploaded = null;
  if (storeDir) {
    uploaded = await uploadPublishedStore({ storage: published, storeDir, limitBytes, extraBytes: stateBytes, beforeLibrary: save });
  } else {
    const held = await state.bucketBytes();
    if (held + stateBytes > limitBytes) throw new Error(`refusing to save state: bucket holds ${held} bytes, this adds ${stateBytes}, limit is ${limitBytes} bytes`);
    await save();
  }
  await allowed();
  await movePointer(state, manifest);
  return uploaded;
}

// The pointer's history lists only runs that finished, so those sets are kept. Any other set older than the
// pointer's belongs to a run that stopped part-way and can never be adopted.
export async function pruneSets(state) {
  const pointer = await readPointer(state);
  if (!pointer) return [];
  const old = (await setIds(state)).filter((id) => id < pointer.set && !pointer.history.includes(id));
  for (const { key } of await state.list()) {
    if (old.some((id) => key.startsWith(`sets/${id}/`))) await state.remove(key);
  }
  return old;
}

// A trial that failed before its first library.json leaves images that publishing refuses to start over. Only a
// trial with no library is emptied.
export async function clearTrialLeftovers(published, { root, libraryMd5 }) {
  if (root !== 'trial/' || libraryMd5) return 0;
  const left = (await published.list()).filter(({ key }) => key !== WRITER_KEY);
  for (const { key } of left) await published.remove(key);
  return left.length;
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
  // A Screen can stay while one of its Versions is gone, so Versions are counted on their own.
  const versions = (library) => (library.screens ?? []).flatMap((screen) => (screen.versions ?? [])
    .map((version) => ({ id: `${screen.id} ${version.id}`, productId: screen.productId })));
  const of = { products: (library) => library.products ?? [], screens: (library) => library.screens ?? [], versions };
  for (const [kind, domainOf] of [['products', (p) => p.domain ?? p.id], ['screens', (s) => s.productId], ['versions', (v) => v.productId]]) {
    const kept = new Set(of[kind](next).map((entry) => entry.id));
    const before = of[kind](live);
    const lost = before.filter((entry) => !kept.has(entry.id) && !inDomainList(blocklist, String(domainOf(entry)).toLowerCase()));
    if (lost.length > before.length * maxShare) {
      return `${lost.length} of ${before.length} ${kind} would disappear (more than ${maxShare * 100}%), for example ${lost.slice(0, 3).map((e) => e.id).join(', ')}`;
    }
  }
  return null;
}
