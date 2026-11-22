export type Access = 'public' | 'member';
export type Viewport = 'desktop' | 'mobile';
export type Kind = 'website' | 'web-app' | 'mobile-app';

export type SectionResult = {
  id: string;
  flavor: string;
  product: string;
  viewport: Viewport;
  capturedAt: string;
  imageUrl: string;
  thaiRatio: number | null;
};

export type SectionSource = { kind: Kind; pageId: string; pageTitle: string | null; pagePath: string; section: number; sectionCount: number };
export type FlavorResult = { id: string; name: string; nameTh: string | null; sectionCount: number };
export type ScreenSections = {
  id: string; pageId: string; product: string; kind: Kind; viewport: Viewport; pageTitle: string | null; pagePath: string;
  capturedAt: string; sectionCount: number; sections: SectionResult[];
};
export type ProductResult = { id: string; name: string; domain: string; category: string | null; kinds: Kind[]; sectionCount: number; pageCount: number; iconUrl: string | null; iconWidth: number | null; iconHeight: number | null };
export type FlowResult = { id: string; productId: string; kind: Kind; name: string; capturedAt: string; month: string; screenCount: number };
export type FlowNameResult = { name: string; flowCount: number; productCount: number; screenCount: number };

export type PublishedLibrary = {
  dir: string | null;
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
  listScreens(options: { access: Access; kind?: Kind; product?: string; month?: string; viewport?: Viewport }): ScreenSections[];
  getScreen(options: { access: Access; id: string }): ScreenSections;
  getFlavor(options: { access: Access; id: string }): FlavorResult;
  getProduct(options: { access: Access; id: string; kind?: Kind }): ProductResult;
  listFlows(options: { access: Access; kind?: Kind; product?: string; month?: string; name?: string }): FlowResult[];
  listFlowNames(options: { access: Access; kind?: Kind }): FlowNameResult[];
  getFlow(options: { access: Access; id: string }): FlowResult & { screens: SectionResult[] };
  searchSections(options: {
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
  }): { total: number; results: SectionResult[] };
  getSection(options: { access: Access; id: string }): SectionResult & { versions: SectionResult[] };
  getSectionSize(options: { access: Access; id: string }): { width: number; height: number };
  getSectionSource(options: { access: Access; id: string }): SectionSource;
  resolveImage(options: { access: Access; key: string }): { key: string; filePath: string | null };
};

export const PAGE_CHROME: string;
export const BLOCK_PAGE: string;
export const KINDS: Kind[];
export function monthOf(capturedAt: string): string;

export type LibraryErrorCode = 'unknown_section' | 'unknown_screen' | 'unknown_flavor' | 'unknown_product' | 'unknown_flow' | 'unknown_image' | 'invalid_access' | 'invalid_argument';

// The class is not exported: instanceof misses errors from another bundled copy of this module.
export function libraryErrorCode(error: unknown): LibraryErrorCode | null;

export function loadPublishedLibrary(dir: string): PublishedLibrary;
export function parsePublishedLibrary(text: string, options?: { dir?: string | null; label?: string }): PublishedLibrary;

export function createLibraryQuery(
  library: PublishedLibrary,
  options?: {
    imageUrlFor?: (key: string) => string;
    isBlocked?: (entry: { screen: unknown; version: unknown }) => boolean;
  },
): LibraryQuery;
