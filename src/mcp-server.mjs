// The library's MCP server (#24): a thin wrapper over the gallery's query module (gallery-ia src/library-query.mjs),
// so the servable rule (blur done, not blocked, not page-chrome, not an error page) lives in one place.
// There is no membership (ADR 0005): nothing is capped and every image is full resolution. No tool takes an
// access level, a key or a login. Images are served only through resolveImage: Screen images from images/full
// and Product icons from images/icons. Locally the file must sit inside that folder. From B2 the bytes are
// fetched from the gallery CDN for the key the query module resolved, one request and no retry.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { McpServer, ResourceTemplate, ResourceNotFoundError } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { inDomainList, loadDomainList } from './capture-ingest.mjs';

// The query module still checks an access argument, but both of its values answer the same (ADR 0005).
const ACCESS = 'public';
export const IMAGE_URI_PREFIX = 'thai-ui-library://images/';
// The two folders of the store that are served, with the file types each may hold.
const SERVED_IMAGES = {
  full: { jpg: 'image/jpeg', webp: 'image/webp' },
  icons: { png: 'image/png' },
};
const IMAGE_FILE = /^[0-9a-f]{64}\.([a-z]+)$/;

// Image keys look like images/full/<sha256>.webp; clients see them as thai-ui-library://images/full/<sha256>.webp.
// The 720 px variant in images/public is no longer served, so it has no address.
export function imageUrlFor(key) {
  const folder = Object.keys(SERVED_IMAGES).find((name) => key.startsWith(`images/${name}/`));
  return folder ? `${IMAGE_URI_PREFIX}${key.slice('images/'.length)}` : null;
}

// The published library, re-read whenever library.json is replaced (the publisher renames a new file in place),
// so a running server answers from the newest publish. The block and quarantine lists are re-read on every call.
function libraryFromText(libraryQuery, text) {
  if (typeof libraryQuery.parsePublishedLibrary === 'function') {
    return libraryQuery.parsePublishedLibrary(text, { label: 'b2:published/library.json' });
  }
  // The pinned query module (library-query-16397a8) has no parsePublishedLibrary. Its resolveImage
  // always does path.join(library.dir, key), which throws when dir is null. Give it a real folder
  // so the join succeeds. Image bytes are still fetched by key; this folder has no image files.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thai-ui-mcp-library-'));
  fs.writeFileSync(path.join(dir, 'library.json'), text);
  return libraryQuery.loadPublishedLibrary(dir);
}

// `remote` is a createRemoteLibrary() handle. Without it, library.json is read from storeDir.
export function createLibrarySource({ storeDir, libraryQuery, denyListFiles = [], remote = null }) {
  let snapshot = null;
  return function current() {
    const denied = loadDomainList(denyListFiles);
    if (remote) {
      const stamp = remote.stamp();
      if (!snapshot || snapshot.stamp !== stamp) {
        const text = remote.text();
        if (!text) throw new Error('The published library is unavailable after a Backblaze error. Try again shortly.');
        const previous = snapshot?.library?.dir;
        snapshot = { stamp, library: libraryFromText(libraryQuery, text) };
        if (previous && previous !== snapshot.library.dir && String(previous).includes(`${path.sep}thai-ui-mcp-library-`)) {
          fs.rmSync(previous, { recursive: true, force: true });
        }
      }
    } else {
      const file = path.join(storeDir, 'library.json');
      const stat = fs.statSync(file);
      const stamp = `${stat.ino}:${stat.size}:${stat.mtimeMs}`;
      if (!snapshot || snapshot.stamp !== stamp) {
        snapshot = { stamp, library: libraryQuery.loadPublishedLibrary(storeDir) };
      }
    }
    const isBlocked = ({ screen }) => inDomainList(denied, String(screen.productId).toLowerCase());
    return { library: snapshot.library, query: libraryQuery.createLibraryQuery(snapshot.library, { imageUrlFor, isBlocked }) };
  };
}

const json = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }], structuredContent: value });
const toolError = (error) => ({ isError: true, content: [{ type: 'text', text: error.code ? `${error.code}: ${error.message}` : error.message }] });

// Reads the bytes of one image the query module agrees to serve, or throws ResourceNotFoundError.
// `folder` is full or icons, and `file` is the name inside it.
const imageUnavailable = (error) => /unavailable|Not retrying/i.test(error?.message ?? '');

export async function readImage({ current, storeDir, folder, file, readRemote = null }) {
  const uri = `${IMAGE_URI_PREFIX}${folder}/${file}`;
  const types = Object.hasOwn(SERVED_IMAGES, folder) ? SERVED_IMAGES[folder] : {};
  const extension = IMAGE_FILE.exec(file)?.[1] ?? '';
  const mimeType = Object.hasOwn(types, extension) ? types[extension] : null;
  if (!mimeType) throw new ResourceNotFoundError(uri, 'No servable image has that address');
  let resolved;
  try {
    resolved = current().query.resolveImage({ access: ACCESS, key: `images/${folder}/${file}` });
  } catch {
    throw new ResourceNotFoundError(uri, 'No servable image has that address');
  }
  if (readRemote) {
    const bytes = await readRemote(resolved.key);
    if (!bytes) throw new ResourceNotFoundError(uri, 'No servable image has that address');
    return { uri, mimeType, bytes: Buffer.from(bytes) };
  }
  const folderDir = fs.realpathSync(path.join(storeDir, 'images', folder));
  const real = fs.realpathSync(resolved.filePath);
  if (path.dirname(real) !== folderDir) throw new ResourceNotFoundError(uri, 'No servable image has that address');
  return { uri, mimeType, bytes: fs.readFileSync(real) };
}

export function createMcpServer({ current, storeDir = null, readRemote = null, beforeRead = async () => {}, version }) {
  const server = new McpServer(
    { name: 'thai-ui-library', version },
    { instructions: 'Thai web UI reference library. A Screen is one whole page at one size; a Section is one slice of it. Start with list_products (websites, web apps, mobile apps), list_flavors (section kinds, e.g. fund list) or search_sections. list_screens gives the whole pages of a product, in page order, with their Sections. Flows are tasks (e.g. onboarding) across Screens: list_flows, get_flow. Everything is returned, nothing is capped, and images are full resolution. Use get_section_image to see a Section.' },
  );
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const kind = z.enum(['website', 'web-app', 'mobile-app']);
  const viewport = z.enum(['desktop', 'mobile']);
  const month = z.string().describe('Capture month in Bangkok time, YYYY-MM');
  const call = async (ask) => {
    try {
      await beforeRead();
      return json(ask(current().query));
    } catch (error) {
      if (error.name === 'LibraryError' || imageUnavailable(error)) return toolError(error);
      throw error;
    }
  };

  server.registerTool('list_flavors', {
    title: 'List page kinds',
    description: 'Every Flavor (kind of section, e.g. fund list) that has servable Sections, with its Section count. Page chrome (footers, cookie banners) is left out.',
    inputSchema: z.object({}).strict(),
    annotations: readOnly,
  }, async () => call((query) => ({ flavors: query.listFlavors({ access: ACCESS }) })));

  server.registerTool('list_products', {
    title: 'List products',
    description: 'Every Product (website, web app or mobile app) that has servable Sections, with its kinds, its page count (Screens at one size) and Section count, and its icon (iconUrl, iconWidth, iconHeight; null when it has none). Optionally only one kind or category; counts then cover that kind.',
    inputSchema: z.object({
      kind: kind.optional(),
      category: z.string().optional().describe('Category id, e.g. finance-investment'),
    }).strict(),
    annotations: readOnly,
  }, async ({ kind: wanted, category }) => call((query) => ({ products: query.listProducts({ access: ACCESS, kind: wanted, category }) })));

  server.registerTool('search_sections', {
    title: 'Search Sections',
    description: 'Sections matching every word of `text` (Flavor name, Thai Flavor name, tile text, page title) and the given filters, newest first. `total` is the full match count; every match can be paged through with limit and offset.',
    inputSchema: z.object({
      text: z.string().optional(),
      flavor: z.string().optional().describe('Flavor id from list_flavors'),
      product: z.string().optional().describe('Product id from list_products'),
      category: z.string().optional(),
      kind: kind.optional(),
      month: month.optional(),
      viewport: viewport.optional(),
      limit: z.number().int().min(1).optional().describe('Default 20'),
      offset: z.number().int().min(0).optional(),
    }).strict(),
    annotations: readOnly,
  }, async (args) => call((query) => {
    const { total, results } = query.searchSections({ access: ACCESS, ...args });
    return { total, returned: results.length, results };
  }));

  server.registerTool('get_section', {
    title: 'Get a Section',
    description: 'One Section with all its servable Versions, newest first, plus where it was cut from (kind, page id, page title, path, section n of m) and its image size.',
    inputSchema: z.object({ id: z.string().describe('Section id from search_sections') }).strict(),
    annotations: readOnly,
  }, async ({ id }) => call((query) => ({
    ...query.getSection({ access: ACCESS, id }),
    source: query.getSectionSource({ access: ACCESS, id }),
    size: query.getSectionSize({ access: ACCESS, id }),
  })));

  server.registerTool('get_section_image', {
    title: 'Get a Section image',
    description: 'The full-resolution image of a Section\'s newest servable Version (or the given Version).',
    inputSchema: z.object({ id: z.string().describe('Section id'), version: z.string().optional().describe('Version id from get_section') }).strict(),
    annotations: readOnly,
  }, async ({ id, version }) => {
    try {
      await beforeRead();
      const section = current().query.getSection({ access: ACCESS, id });
      const chosen = version === undefined ? section.versions[0] : section.versions.find((candidate) => candidate.id === version);
      if (!chosen) return toolError({ code: 'unknown_version', message: `Section "${id}" has no servable Version "${version}"` });
      const [folder, file] = chosen.imageUrl.slice(IMAGE_URI_PREFIX.length).split('/');
      const { uri, mimeType, bytes } = await readImage({ current, storeDir, folder, file, readRemote });
      return {
        content: [
          { type: 'image', data: bytes.toString('base64'), mimeType },
          { type: 'text', text: JSON.stringify({ id, version: chosen.id, imageUrl: uri }) },
        ],
      };
    } catch (error) {
      if (error.name === 'LibraryError' || error instanceof ResourceNotFoundError || imageUnavailable(error)) return toolError(error);
      throw error;
    }
  });

  server.registerTool('list_screens', {
    title: 'List Screens',
    description: 'The Screens (whole pages, one size each) of a product, kind, capture month or size, in page order. Each Screen carries its Sections in reading order, with their image addresses. A product has the same pages at both sizes.',
    inputSchema: z.object({
      product: z.string().optional().describe('Product id from list_products'),
      kind: kind.optional(),
      month: month.optional(),
      viewport: viewport.optional(),
    }).strict(),
    annotations: readOnly,
  }, async (args) => call((query) => {
    const screens = query.listScreens({ access: ACCESS, ...args });
    return { total: screens.length, screens };
  }));

  server.registerTool('get_screen', {
    title: 'Get a Screen',
    description: 'One Screen (a whole page at one size) with its Sections in reading order.',
    inputSchema: z.object({ id: z.string().describe('Screen id from list_screens') }).strict(),
    annotations: readOnly,
  }, async ({ id }) => call((query) => query.getScreen({ access: ACCESS, id })));

  server.registerTool('list_flows', {
    title: 'List Flows',
    description: 'Flows (a task such as onboarding, followed across a product\'s Screens) with the number of Screens in each. Flows with the same name can be compared across products.',
    inputSchema: z.object({
      product: z.string().optional().describe('Product id from list_products'),
      kind: kind.optional(),
      month: month.optional(),
      name: z.string().optional().describe('Flow name, e.g. Onboarding'),
    }).strict(),
    annotations: readOnly,
  }, async (args) => call((query) => ({ flows: query.listFlows({ access: ACCESS, ...args }) })));

  server.registerTool('get_flow', {
    title: 'Get a Flow',
    description: 'One Flow with its Sections in the order of the task, each as it looked in the Flow\'s capture month.',
    inputSchema: z.object({ id: z.string().describe('Flow id from list_flows') }).strict(),
    annotations: readOnly,
  }, async ({ id }) => call((query) => query.getFlow({ access: ACCESS, id })));

  // No list callback: the library is browsed through the tools, not downloaded in bulk.
  server.registerResource('image', new ResourceTemplate(`${IMAGE_URI_PREFIX}{folder}/{file}`, { list: undefined }), {
    title: 'Section image or product icon',
    description: 'A full-resolution Section image or a product icon, by the imageUrl or iconUrl a tool returned.',
  }, async (_uri, { folder, file }) => {
    await beforeRead();
    const { uri, mimeType, bytes } = await readImage({ current, storeDir, folder: String(folder), file: String(file), readRemote });
    return { contents: [{ uri, mimeType, blob: bytes.toString('base64') }] };
  });

  return server;
}

export async function loadLibraryQuery(modulePath) {
  return import(pathToFileURL(path.resolve(modulePath)).href);
}
