// The library's MCP server (#24): a thin wrapper over the gallery's query module (gallery-mvp src/library-query.mjs),
// so the servable rule (blur done, not blocked, not page-chrome) and the public cap live in one place.
// Access is fixed here to "public": no tool takes an access level, a key or a login, so a client cannot ask for
// full-resolution images. Member access waits for the MCP key/login decision (see docs/adr/0005-mcp-access.md).
// Images are served only through resolveImage, as the 720 px watermarked public variant.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { McpServer, ResourceTemplate, ResourceNotFoundError } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { inDomainList, loadDomainList } from './capture-ingest.mjs';

export const ACCESS = 'public';
export const IMAGE_URI_PREFIX = 'thai-ui-library://images/public/';
const PUBLIC_IMAGE_FILE = /^[0-9a-f]{64}\.jpg$/;

// Image keys look like images/public/<sha256>.jpg; clients see them as thai-ui-library://images/public/<sha256>.jpg.
export function imageUrlFor(key) {
  return key.startsWith('images/public/') ? `${IMAGE_URI_PREFIX}${key.slice('images/public/'.length)}` : null;
}

// The published library, re-read whenever library.json is replaced (the publisher renames a new file in place),
// so a running server answers from the newest publish. The block and quarantine lists are re-read on every call.
export function createLibrarySource({ storeDir, libraryQuery, denyListFiles = [] }) {
  const file = path.join(storeDir, 'library.json');
  let snapshot = null;
  return function current() {
    const stat = fs.statSync(file);
    const stamp = `${stat.ino}:${stat.size}:${stat.mtimeMs}`;
    const denied = loadDomainList(denyListFiles);
    if (!snapshot || snapshot.stamp !== stamp) {
      const library = libraryQuery.loadPublishedLibrary(storeDir);
      snapshot = { stamp, library };
    }
    const isBlocked = ({ screen }) => inDomainList(denied, String(screen.productId).toLowerCase());
    return { library: snapshot.library, query: libraryQuery.createLibraryQuery(snapshot.library, { imageUrlFor, isBlocked }) };
  };
}

const json = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }], structuredContent: value });
const toolError = (error) => ({ isError: true, content: [{ type: 'text', text: error.code ? `${error.code}: ${error.message}` : error.message }] });

// Reads the bytes of one public image the query module agrees to serve, or throws ResourceNotFoundError.
export function readPublicImage({ current, storeDir, file }) {
  const uri = `${IMAGE_URI_PREFIX}${file}`;
  if (!PUBLIC_IMAGE_FILE.test(file)) throw new ResourceNotFoundError(uri, 'No servable image has that address');
  let resolved;
  try {
    resolved = current().query.resolveImage({ access: ACCESS, key: `images/public/${file}` });
  } catch {
    throw new ResourceNotFoundError(uri, 'No servable image has that address');
  }
  const publicDir = fs.realpathSync(path.join(storeDir, 'images/public'));
  const real = fs.realpathSync(resolved.filePath);
  if (path.dirname(real) !== publicDir) throw new ResourceNotFoundError(uri, 'No servable image has that address');
  return { uri, bytes: fs.readFileSync(real) };
}

export function createMcpServer({ current, storeDir, version }) {
  const server = new McpServer(
    { name: 'thai-ui-library', version },
    { instructions: 'Thai web UI reference library. Start with list_flavors (page kinds) or search_screens. Results are public: at most 12 per search, images are 720 px wide and watermarked, faces are blurred. Use get_screen_image to see a Screen.' },
  );
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const call = (ask) => {
    try {
      return json(ask(current().query));
    } catch (error) {
      if (error.name === 'LibraryError') return toolError(error);
      throw error;
    }
  };

  server.registerTool('list_flavors', {
    title: 'List page kinds',
    description: 'Every Flavor (page kind, e.g. fund list) that has servable Screens, with its Screen count. Page chrome (footers, cookie banners) is left out.',
    inputSchema: z.object({}).strict(),
    annotations: readOnly,
  }, async () => call((query) => ({ flavors: query.listFlavors({ access: ACCESS }) })));

  server.registerTool('list_products', {
    title: 'List products',
    description: 'Every Product (website) that has servable Screens, with its Screen count. Optionally only one category.',
    inputSchema: z.object({ category: z.string().optional().describe('Category id, e.g. finance-investment') }).strict(),
    annotations: readOnly,
  }, async ({ category }) => call((query) => ({ products: query.listProducts({ access: ACCESS, category }) })));

  server.registerTool('search_screens', {
    title: 'Search Screens',
    description: 'Screens matching every word of `text` (Flavor name, Thai Flavor name, tile text, page title) and the given filters, newest first. '
      + 'Public results stop at 12 in total, whatever limit and offset ask for; `total` is the full match count.',
    inputSchema: z.object({
      text: z.string().optional(),
      flavor: z.string().optional().describe('Flavor id from list_flavors'),
      product: z.string().optional().describe('Product id from list_products'),
      category: z.string().optional(),
      viewport: z.enum(['desktop', 'mobile']).optional(),
      limit: z.number().int().min(1).optional().describe('Default 20; public results stop at 12'),
      offset: z.number().int().min(0).optional(),
    }).strict(),
    annotations: readOnly,
  }, async (args) => call((query) => {
    const { total, results } = query.searchScreens({ access: ACCESS, ...args });
    return { total, returned: results.length, results };
  }));

  server.registerTool('get_screen', {
    title: 'Get a Screen',
    description: 'One Screen with all its servable Versions, newest first, plus where it was cut from (page title, path, section n of m) and its image size.',
    inputSchema: z.object({ id: z.string().describe('Screen id from search_screens') }).strict(),
    annotations: readOnly,
  }, async ({ id }) => call((query) => ({
    ...query.getScreen({ access: ACCESS, id }),
    source: query.getScreenSource({ access: ACCESS, id }),
    size: query.getScreenSize({ access: ACCESS, id }),
  })));

  server.registerTool('get_screen_image', {
    title: 'Get a Screen image',
    description: 'The image of a Screen\'s newest servable Version (or the given Version): 720 px wide, watermarked, faces blurred.',
    inputSchema: z.object({ id: z.string().describe('Screen id'), version: z.string().optional().describe('Version id from get_screen') }).strict(),
    annotations: readOnly,
  }, async ({ id, version }) => {
    try {
      const screen = current().query.getScreen({ access: ACCESS, id });
      const chosen = version === undefined ? screen.versions[0] : screen.versions.find((candidate) => candidate.id === version);
      if (!chosen) return toolError({ code: 'unknown_version', message: `Screen "${id}" has no servable Version "${version}"` });
      const file = chosen.imageUrl.slice(IMAGE_URI_PREFIX.length);
      const { uri, bytes } = readPublicImage({ current, storeDir, file });
      return {
        content: [
          { type: 'image', data: bytes.toString('base64'), mimeType: 'image/jpeg' },
          { type: 'text', text: JSON.stringify({ id, version: chosen.id, imageUrl: uri }) },
        ],
      };
    } catch (error) {
      if (error.name === 'LibraryError' || error instanceof ResourceNotFoundError) return toolError(error);
      throw error;
    }
  });

  // No list callback: the library is browsed through the tools, not downloaded in bulk.
  server.registerResource('screen-image', new ResourceTemplate(`${IMAGE_URI_PREFIX}{file}`, { list: undefined }), {
    title: 'Screen image (public)',
    description: 'A public Screen image by the imageUrl a tool returned.',
    mimeType: 'image/jpeg',
  }, async (_uri, { file }) => {
    const { uri, bytes } = readPublicImage({ current, storeDir, file: String(file) });
    return { contents: [{ uri, mimeType: 'image/jpeg', blob: bytes.toString('base64') }] };
  });

  return server;
}

export async function loadLibraryQuery(modulePath) {
  return import(pathToFileURL(path.resolve(modulePath)).href);
}
