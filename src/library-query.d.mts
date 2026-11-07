export type Access = 'public' | 'member';
export type Viewport = 'desktop' | 'mobile';

export type ScreenResult = {
  id: string;
  flavor: string;
  product: string;
  viewport: Viewport;
  capturedAt: string;
  imageUrl: string;
  thaiRatio: number | null;
};

export type ScreenSource = { pageTitle: string | null; pagePath: string; section: number; sectionCount: number };
export type FlavorResult = { id: string; name: string; nameTh: string | null; screenCount: number };
export type ProductResult = { id: string; name: string; domain: string; category: string | null; screenCount: number };

export type PublishedLibrary = {
  dir: string;
  sample: boolean;
  sampleNote: string | null;
  generatedAt: string | null;
  products: unknown[];
  flavors: unknown[];
  screens: unknown[];
};

export type LibraryQuery = {
  listFlavors(options: { access: Access }): FlavorResult[];
  listProducts(options: { access: Access; category?: string }): ProductResult[];
  getFlavor(options: { access: Access; id: string }): FlavorResult;
  getProduct(options: { access: Access; id: string }): ProductResult;
  searchScreens(options: {
    access: Access;
    text?: string;
    flavor?: string;
    product?: string;
    category?: string;
    viewport?: Viewport;
    limit?: number;
    offset?: number;
  }): { total: number; results: ScreenResult[] };
  getScreen(options: { access: Access; id: string }): ScreenResult & { versions: ScreenResult[] };
  getScreenSize(options: { access: Access; id: string }): { width: number; height: number };
  getScreenSource(options: { access: Access; id: string }): ScreenSource;
  resolveImage(options: { access: Access; key: string }): { key: string; filePath: string };
};

export const PAGE_CHROME: string;
export const PUBLIC_RESULT_CAP: number;

export class LibraryError extends Error {
  code: 'unknown_screen' | 'unknown_flavor' | 'unknown_product' | 'unknown_image' | 'invalid_access' | 'invalid_argument';
}

export function loadPublishedLibrary(dir: string): PublishedLibrary;

export function createLibraryQuery(
  library: PublishedLibrary,
  options?: {
    imageUrlFor?: (key: string) => string;
    isBlocked?: (entry: { screen: unknown; version: unknown }) => boolean;
    publicResultCap?: number;
  },
): LibraryQuery;
