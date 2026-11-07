// Where a visitor opened a Screen from, so the Screen page can step through the same results
// and link back to them. Every value read from the address is checked against the library;
// anything else is dropped, so no link is ever built from raw input.
import type { ScreenResult } from '../../src/library-query.mjs';
import { ACCESS, query } from './library';
import { homeSample } from './home-sample';
import { groupByPage, inPageOrder } from './page-groups';
import { flavorTitle, viewportLabel } from './words';

export const PRODUCT_TEASER_SIZE = 6;

type Device = 'desktop' | 'mobile';
type SearchParams = Record<string, string | string[] | undefined>;

export type FlavorFilters = { device?: Device; product?: string };

export type BrowseContext =
  | { kind: 'flavor'; flavorId: string; filters: FlavorFilters }
  | { kind: 'product'; productId: string }
  | { kind: 'home' };

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function readFlavorFilters(params: SearchParams): FlavorFilters {
  const filters: FlavorFilters = {};
  const device = first(params.device);
  if (device === 'desktop' || device === 'mobile') filters.device = device;
  const product = first(params.product);
  if (product && query.listProducts({ access: ACCESS }).some((candidate) => candidate.id === product)) filters.product = product;
  return filters;
}

// The public sample of a Flavor: what a signed-out visitor may see, capped by the query service.
// Filters narrow this sample; they never reach past the cap.
export function flavorSample(flavorId: string) {
  return query.searchScreens({ access: ACCESS, flavor: flavorId, limit: 100 });
}

export function applyFlavorFilters(screens: ScreenResult[], filters: FlavorFilters) {
  return screens.filter((screen) =>
    (filters.device === undefined || screen.viewport === filters.device) &&
    (filters.product === undefined || screen.product === filters.product));
}

export function productTeaser(productId: string) {
  return query.searchScreens({ access: ACCESS, product: productId, limit: PRODUCT_TEASER_SIZE });
}

// In reading order (device, page, section), the order the cards show and the Screen page steps through.
export function resultsFor(context: BrowseContext): ScreenResult[] {
  if (context.kind === 'flavor') return inPageOrder(applyFlavorFilters(flavorSample(context.flavorId).results, context.filters));
  if (context.kind === 'product') return inPageOrder(productTeaser(context.productId).results);
  return inPageOrder(homeSample());
}

// The other sections of a Screen's page within the same list, in order (the Screen included).
export function pageSections(context: BrowseContext, screenId: string): ScreenResult[] {
  for (const group of groupByPage(resultsFor(context))) {
    const page = group.pages.find((candidate) => candidate.screens.some((screen) => screen.id === screenId));
    if (page) return page.screens;
  }
  return [];
}

// The Screen page reads its context from ?in=…; the Flavor and Product come from the Screen itself.
export function readScreenContext(params: SearchParams, screen: ScreenResult): BrowseContext {
  const origin = first(params.in);
  if (origin === 'product') return { kind: 'product', productId: screen.product };
  if (origin === 'home') return { kind: 'home' };
  return { kind: 'flavor', flavorId: screen.flavor, filters: readFlavorFilters(params) };
}

function filterQuery(filters: FlavorFilters) {
  const params = new URLSearchParams();
  if (filters.device) params.set('device', filters.device);
  if (filters.product) params.set('product', filters.product);
  return params;
}

export function flavorHref(flavorId: string, filters: FlavorFilters = {}) {
  const search = filterQuery(filters).toString();
  return `/flavors/${encodeURIComponent(flavorId)}${search ? `?${search}` : ''}`;
}

export function screenHref(screenId: string, context: BrowseContext) {
  const params = context.kind === 'flavor' ? filterQuery(context.filters) : new URLSearchParams();
  if (context.kind !== 'flavor') params.set('in', context.kind);
  const search = params.toString();
  return `/screens/${encodeURIComponent(screenId)}${search ? `?${search}` : ''}`;
}

export function cardAnchor(screenId: string) {
  return `s-${screenId}`;
}

// Back to the list the visitor came from, scrolled to the Screen they opened.
// A list shows one card per page, anchored at the page's first section.
export function resultsHref(context: BrowseContext, screenId: string) {
  const [lead] = pageSections(context, screenId);
  const anchor = `#${cardAnchor(lead?.id ?? screenId)}`;
  if (context.kind === 'flavor') return flavorHref(context.flavorId, context.filters) + anchor;
  if (context.kind === 'product') return `/products/${encodeURIComponent(context.productId)}${anchor}`;
  return `/${anchor}`;
}

export function contextLabel(context: BrowseContext) {
  if (context.kind === 'home') return 'Home page sample';
  if (context.kind === 'product') return query.getProduct({ access: ACCESS, id: context.productId }).name;
  const parts = [flavorTitle(query.getFlavor({ access: ACCESS, id: context.flavorId }))];
  if (context.filters.device) parts.push(viewportLabel[context.filters.device]);
  if (context.filters.product) parts.push(query.getProduct({ access: ACCESS, id: context.filters.product }).name);
  return parts.join(' · ');
}
