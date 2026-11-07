// Where a visitor opened a Screen from, so the Screen page can step through the same results
// and link back to them. Every value read from the address is checked against the library;
// anything else is dropped, so no link is ever built from raw input.
import type { ScreenResult } from '../../src/library-query.mjs';
import { ACCESS, query } from './library';
import { type Device, otherDevice, withDevice } from './device-mode';
import { homeSample } from './home-sample';
import { groupByPage, inPageOrder } from './page-groups';
import { flavorTitle } from './words';

export const PRODUCT_TEASER_SIZE = 6;

type SearchParams = Record<string, string | string[] | undefined>;

export type FlavorFilters = { product?: string };

// Every list is one device's: the device is part of where a visitor is, not a filter.
export type BrowseContext =
  | { kind: 'flavor'; flavorId: string; device: Device; filters: FlavorFilters }
  | { kind: 'product'; productId: string; device: Device }
  | { kind: 'home'; device: Device };

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function readFlavorFilters(params: SearchParams): FlavorFilters {
  const filters: FlavorFilters = {};
  const product = first(params.product);
  if (product && query.listProducts({ access: ACCESS }).some((candidate) => candidate.id === product)) filters.product = product;
  return filters;
}

// The public sample of a Flavor on one device: what a signed-out visitor may see, capped by the
// query service. Filters narrow this sample; they never reach past the cap.
export function flavorSample(flavorId: string, device: Device) {
  return query.searchScreens({ access: ACCESS, flavor: flavorId, viewport: device, limit: 100 });
}

export function applyFlavorFilters(screens: ScreenResult[], filters: FlavorFilters) {
  return screens.filter((screen) => filters.product === undefined || screen.product === filters.product);
}

export function productTeaser(productId: string, device: Device) {
  return query.searchScreens({ access: ACCESS, product: productId, viewport: device, limit: PRODUCT_TEASER_SIZE });
}

// In reading order (page, then section), the order the cards show and the Screen page steps through.
export function resultsFor(context: BrowseContext): ScreenResult[] {
  if (context.kind === 'flavor') return inPageOrder(applyFlavorFilters(flavorSample(context.flavorId, context.device).results, context.filters));
  if (context.kind === 'product') return inPageOrder(productTeaser(context.productId, context.device).results);
  return inPageOrder(homeSample(context.device));
}

// The other sections of a Screen's page within the same list, in order (the Screen included).
export function pageSections(context: BrowseContext, screenId: string): ScreenResult[] {
  for (const group of groupByPage(resultsFor(context))) {
    const page = group.pages.find((candidate) => candidate.screens.some((screen) => screen.id === screenId));
    if (page) return page.screens;
  }
  return [];
}

// The Screen page reads its list from ?in=…; the Flavor, Product and device come from the Screen itself.
export function readScreenContext(params: SearchParams, screen: ScreenResult): BrowseContext {
  const origin = first(params.in);
  const device = screen.viewport;
  if (origin === 'product') return { kind: 'product', productId: screen.product, device };
  if (origin === 'home') return { kind: 'home', device };
  return { kind: 'flavor', flavorId: screen.flavor, device, filters: readFlavorFilters(params) };
}

// The same captured page on the other device, preferring a section of the same page type, then the
// same section number, then its first section. Null when that page was not captured (or is not in
// the public sample) on the other device.
export function counterpartOf(screen: ScreenResult, device: Device = otherDevice(screen.viewport)) {
  const source = query.getScreenSource({ access: ACCESS, id: screen.id });
  const sections = query.searchScreens({ access: ACCESS, product: screen.product, viewport: device, limit: 100 }).results
    .map((candidate) => ({ candidate, source: query.getScreenSource({ access: ACCESS, id: candidate.id }) }))
    .filter((entry) => entry.source.pagePath === source.pagePath)
    .sort((a, b) => a.source.section - b.source.section);
  const sameFlavor = sections.filter((entry) => entry.candidate.flavor === screen.flavor);
  const pick = sameFlavor.find((entry) => entry.source.section === source.section) ?? sameFlavor[0]
    ?? sections.find((entry) => entry.source.section === source.section) ?? sections[0];
  return pick?.candidate ?? null;
}

export function homeHref(device: Device) {
  return withDevice('/', device);
}

export function flavorsHref(device: Device) {
  return withDevice('/flavors', device);
}

export function flavorHref(flavorId: string, device: Device, filters: FlavorFilters = {}) {
  const params = new URLSearchParams();
  if (filters.product) params.set('product', filters.product);
  const search = params.toString();
  return withDevice(`/flavors/${encodeURIComponent(flavorId)}${search ? `?${search}` : ''}`, device);
}

export function productHref(productId: string, device: Device) {
  return withDevice(`/products/${encodeURIComponent(productId)}`, device);
}

export function screenHref(screenId: string, context: BrowseContext) {
  const params = new URLSearchParams();
  if (context.kind === 'flavor' && context.filters.product) params.set('product', context.filters.product);
  if (context.kind !== 'flavor') params.set('in', context.kind);
  const search = params.toString();
  return withDevice(`/screens/${encodeURIComponent(screenId)}${search ? `?${search}` : ''}`, context.device);
}

export function cardAnchor(screenId: string) {
  return `s-${screenId}`;
}

// Back to the list the visitor came from, scrolled to the Screen they opened.
// A list shows one card per page, anchored at the page's first section.
export function resultsHref(context: BrowseContext, screenId: string) {
  const [lead] = pageSections(context, screenId);
  const anchor = `#${cardAnchor(lead?.id ?? screenId)}`;
  return listHref(context) + anchor;
}

export function listHref(context: BrowseContext) {
  if (context.kind === 'flavor') return flavorHref(context.flavorId, context.device, context.filters);
  if (context.kind === 'product') return productHref(context.productId, context.device);
  return homeHref(context.device);
}

export function contextLabel(context: BrowseContext) {
  if (context.kind === 'home') return 'Home page sample';
  if (context.kind === 'product') return query.getProduct({ access: ACCESS, id: context.productId }).name;
  const parts = [flavorTitle(query.getFlavor({ access: ACCESS, id: context.flavorId }))];
  if (context.filters.product) parts.push(query.getProduct({ access: ACCESS, id: context.filters.product }).name);
  return parts.join(' · ');
}
