// Where a visitor opened a Screen from, so the Screen page can step through the same results
// and link back to them. Every value read from the address is checked against the library;
// anything else is dropped, so no link is ever built from raw input.
import type { SectionResult } from '../../src/library-query.mjs';
import { ACCESS, EVERY_SCREEN, query } from './library';
import { type Device, withDevice } from './device-mode';
import { groupByPage, inPageOrder } from './page-groups';
import { flavorHref, flowHref, productHref, productPatternsHref, withItem, type FlavorFilters } from './links';
import type { Kind } from './product-kinds';
import { flavorTitle } from './words';

type SearchParams = Record<string, string | string[] | undefined>;

// Every list is one device's: the device is part of where a visitor is, not a filter.
// productKind is the Product Kind the list belongs to (Website, Web App, Mobile App).
export type BrowseContext =
  | { kind: 'flavor'; productKind: Kind; flavorId: string; device: Device; filters: FlavorFilters }
  | { kind: 'product'; productKind: Kind; productId: string; month: string; device: Device }
  | { kind: 'page'; productKind: Kind; productId: string; month: string; pageId: string; device: Device }
  | { kind: 'flow'; productKind: Kind; flowId: string; device: Device };

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export function readFlavorFilters(productKind: Kind, params: SearchParams): FlavorFilters {
  const filters: FlavorFilters = {};
  const product = first(params.product);
  if (product && query.listProducts({ access: ACCESS, kind: productKind }).some((candidate) => candidate.id === product)) filters.product = product;
  return filters;
}

// Every Screen of a Flavor on one device. Filters narrow this list.
export function flavorSample(productKind: Kind, flavorId: string, device: Device) {
  return query.searchSections({ access: ACCESS, kind: productKind, flavor: flavorId, viewport: device, limit: EVERY_SCREEN });
}

export function applyFlavorFilters(screens: SectionResult[], filters: FlavorFilters) {
  return screens.filter((screen) => filters.product === undefined || screen.product === filters.product);
}

// Every Screen of one Product for one capture month on one device.
export function productSample(productKind: Kind, productId: string, month: string, device: Device) {
  return query.searchSections({ access: ACCESS, kind: productKind, product: productId, month, viewport: device, limit: EVERY_SCREEN });
}

// In reading order (page, then section), the order the cards show and the Screen page steps through.
// A Flow keeps the order of its task instead.
export function resultsFor(context: BrowseContext): SectionResult[] {
  if (context.kind === 'flavor') return inPageOrder(applyFlavorFilters(flavorSample(context.productKind, context.flavorId, context.device).results, context.filters));
  if (context.kind === 'product') return inPageOrder(productSample(context.productKind, context.productId, context.month, context.device).results);
  if (context.kind === 'page') return pageSectionsOf(context);
  return query.getFlow({ access: ACCESS, id: context.flowId }).screens;
}

// The Sections of one page at one size, in the order they were cut.
function pageSectionsOf(context: { productKind: Kind; productId: string; month: string; pageId: string; device: Device }) {
  const screen = query.listScreens({ access: ACCESS, kind: context.productKind, product: context.productId, month: context.month, viewport: context.device })
    .find((candidate) => candidate.pageId === context.pageId);
  return screen?.sections ?? [];
}

// The other sections of a Screen's page within the same list, in order (the Screen included).
export function pageSections(context: BrowseContext, screenId: string): SectionResult[] {
  for (const group of groupByPage(resultsFor(context))) {
    const page = group.pages.find((candidate) => candidate.screens.some((screen) => screen.id === screenId));
    if (page) return page.screens;
  }
  return [];
}

// The Screen page reads its list from ?in=…; the Product Kind, Flavor, Product and device come from the Screen itself.
export function readScreenContext(params: SearchParams, screen: SectionResult, productKind: Kind): BrowseContext {
  const origin = first(params.in);
  const device = screen.viewport;
  if (origin === 'page' || origin === 'product') {
    const months = query.listProductMonths({ access: ACCESS, id: screen.product, kind: productKind });
    const asked = first(params.month);
    const month = asked && months.includes(asked) ? asked : months[0];
    if (origin === 'page') return { kind: 'page', productKind, productId: screen.product, month, pageId: query.getSectionSource({ access: ACCESS, id: screen.id }).pageId, device };
    return { kind: 'product', productKind, productId: screen.product, month, device };
  }
  if (origin === 'flow') {
    const flowId = first(params.flow);
    if (flowId && query.listFlows({ access: ACCESS, kind: productKind, product: screen.product }).some((flow) => flow.id === flowId)) {
      return { kind: 'flow', productKind, flowId, device };
    }
  }
  // Patterns are listed at Desktop size only, so a Mobile Section with no list named is opened from its page.
  if (productKind === 'website' && device === 'mobile') {
    return { kind: 'page', productKind, productId: screen.product, month: query.listProductMonths({ access: ACCESS, id: screen.product, kind: productKind })[0], pageId: query.getSectionSource({ access: ACCESS, id: screen.id }).pageId, device };
  }
  return { kind: 'flavor', productKind, flavorId: screen.flavor, device, filters: readFlavorFilters(productKind, params) };
}

export function screenHref(screenId: string, context: BrowseContext) {
  const params = new URLSearchParams();
  // Website is the kind when the address names none.
  if (context.productKind !== 'website') params.set('kind', context.productKind);
  if (context.kind === 'flavor' && context.filters.product) params.set('product', context.filters.product);
  if (context.kind !== 'flavor') params.set('in', context.kind);
  if (context.kind === 'product' || context.kind === 'page') params.set('month', context.month);
  if (context.kind === 'flow') params.set('flow', context.flowId);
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
  // A Product page shows one pattern at a time: return to the Screen's own.
  const list = context.kind === 'product' ? withItem(listHref(context), query.getSection({ access: ACCESS, id: screenId }).flavor) : listHref(context);
  return list + anchor;
}

export function listHref(context: BrowseContext) {
  if (context.kind === 'flavor') return flavorHref(context.productKind, context.flavorId, context.filters);
  if (context.kind === 'product') return productPatternsHref(context.productKind, context.productId, context.month, context.device);
  if (context.kind === 'page') return withItem(productHref(context.productKind, context.productId, context.device, context.month), context.pageId);
  const flow = query.getFlow({ access: ACCESS, id: context.flowId });
  return flowHref(context.productKind, flow, context.device);
}

export function contextLabel(context: BrowseContext) {
  if (context.kind === 'product') return query.getProduct({ access: ACCESS, id: context.productId }).name;
  if (context.kind === 'page') return query.getProduct({ access: ACCESS, id: context.productId }).name;
  if (context.kind === 'flow') return query.getFlow({ access: ACCESS, id: context.flowId }).name;
  const parts = [flavorTitle(query.getFlavor({ access: ACCESS, id: context.flavorId }))];
  if (context.filters.product) parts.push(query.getProduct({ access: ACCESS, id: context.filters.product }).name);
  return parts.join(' · ');
}
