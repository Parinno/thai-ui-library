export type Access = 'public' | 'member';
export type Viewport = 'desktop' | 'mobile';
export type Kind = 'website' | 'web-app' | 'mobile-app';

export type ScreenResult = {
  id: string;
  flavor: string;
  product: string;
  viewport: Viewport;
  capturedAt: string;
  imageUrl: string;
  thaiRatio: number | null;
};

export type ScreenSource = { kind: Kind; pageTitle: string | null; pagePath: string; section: number; sectionCount: number };
export type FlavorResult = { id: string; name: string; nameTh: string | null; screenCount: number };
export type ProductResult = { id: string; name: string; domain: string; category: string | null; kinds: Kind[]; screenCount: number; iconUrl: string | null; iconWidth: number | null; iconHeight: number | null };
export type FlowResult = { id: string; productId: string; kind: Kind; name: string; capturedAt: string; month: string; screenCount: number };
export type FlowNameResult = { name: string; flowCount: number; productCount: number; screenCount: number };

export type PublishedLibrary = {
  dir: string;
  sample: boolean;
  sampleNote: string | null;
  generatedAt: string | null;
  products: unknown[];
  flavors: unknown[];
  screens: unknown[];
  flows: unknown[];
};

export type LibraryQuery = {
  listFlavors(options: { access: Access }): FlavorResult[];
  listProducts(options: { access: Access; kind?: Kind; category?: string }): ProductResult[];
  listProductMonths(options: { access: Access; id: string; kind?: Kind }): string[];
  getFlavor(options: { access: Access; id: string }): FlavorResult;
  getProduct(options: { access: Access; id: string; kind?: Kind }): ProductResult;
  listFlows(options: { access: Access; kind?: Kind; product?: string; month?: string; name?: string }): FlowResult[];
  listFlowNames(options: { access: Access; kind?: Kind }): FlowNameResult[];
  getFlow(options: { access: Access; id: string }): FlowResult & { screens: ScreenResult[] };
  searchScreens(options: {
    access: Access;
    text?: string;
    flavor?: string;
    product?: string;
    category?: string;
    kind?: Kind;
    month?: string;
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
export const BLOCK_PAGE: string;
export const KINDS: Kind[];
export function monthOf(capturedAt: string): string;

export class LibraryError extends Error {
  code: 'unknown_screen' | 'unknown_flavor' | 'unknown_product' | 'unknown_flow' | 'unknown_image' | 'invalid_access' | 'invalid_argument';
}

export function loadPublishedLibrary(dir: string): PublishedLibrary;

export function createLibraryQuery(
  library: PublishedLibrary,
  options?: {
    imageUrlFor?: (key: string) => string;
    isBlocked?: (entry: { screen: unknown; version: unknown }) => boolean;
  },
): LibraryQuery;
