// Where a visitor opened a Screen from, so the Screen page can step through the same results
// and link back to them. Every value read from the address is checked against the library;
// anything else is dropped, so no link is ever built from raw input.
import type { ScreenResult } from '../../src/library-query.mjs';
import { ACCESS, query } from './library';
import { type Device, otherDevice, withDevice } from './device-mode';
import { groupByPage, inPageOrder } from './page-groups';
import { flavorHref, flowHref, productHref, withItem, type FlavorFilters } from './links';
import type { Kind } from './product-kinds';
import { flavorTitle } from './words';

type SearchParams = Record<string, string | string[] | undefined>;

// Every list is one device's: the device is part of where a visitor is, not a filter.
// productKind is the Product Kind the list belongs to (Website, Web App, Mobile App).
export type BrowseContext =
  | { kind: 'flavor'; productKind: Kind; flavorId: string; device: Device; filters: FlavorFilters }
  | { kind: 'product'; productKind: Kind; productId: string; month: string; device: Device }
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

// The public sample of a Flavor on one device: what a signed-out visitor may see, capped by the
// query service. Filters narrow this sample; they never reach past the cap.
export function flavorSample(productKind: Kind, flavorId: string, device: Device) {
  return query.searchScreens({ access: ACCESS, kind: productKind, flavor: flavorId, viewport: device, limit: 100 });
}

export function applyFlavorFilters(screens: ScreenResult[], filters: FlavorFilters) {
  return screens.filter((screen) => filters.product === undefined || screen.product === filters.product);
}

// One Product's public sample for one capture month on one device.
export function productSample(productKind: Kind, productId: string, month: string, device: Device) {
  return query.searchScreens({ access: ACCESS, kind: productKind, product: productId, month, viewport: device, limit: 100 });
}

// In reading order (page, then section), the order the cards show and the Screen page steps through.
// A Flow keeps the order of its task instead.
export function resultsFor(context: BrowseContext): ScreenResult[] {
  if (context.kind === 'flavor') return inPageOrder(applyFlavorFilters(flavorSample(context.productKind, context.flavorId, context.device).results, context.filters));
  if (context.kind === 'product') return inPageOrder(productSample(context.productKind, context.productId, context.month, context.device).results);
  return query.getFlow({ access: ACCESS, id: context.flowId }).screens;
}

// The other sections of a Screen's page within the same list, in order (the Screen included).
export function pageSections(context: BrowseContext, screenId: string): ScreenResult[] {
  for (const group of groupByPage(resultsFor(context))) {
    const page = group.pages.find((candidate) => candidate.screens.some((screen) => screen.id === screenId));
    if (page) return page.screens;
  }
  return [];
}

// The Screen page reads its list from ?in=…; the Product Kind, Flavor, Product and device come from the Screen itself.
export function readScreenContext(params: SearchParams, screen: ScreenResult, productKind: Kind): BrowseContext {
  const origin = first(params.in);
  const device = screen.viewport;
  if (origin === 'product') {
    const months = query.listProductMonths({ access: ACCESS, id: screen.product, kind: productKind });
    const asked = first(params.month);
    return { kind: 'product', productKind, productId: screen.product, month: asked && months.includes(asked) ? asked : months[0], device };
  }
  if (origin === 'flow') {
    const flowId = first(params.flow);
    if (flowId && query.listFlows({ access: ACCESS, kind: productKind, product: screen.product }).some((flow) => flow.id === flowId)) {
      return { kind: 'flow', productKind, flowId, device };
    }
  }
  return { kind: 'flavor', productKind, flavorId: screen.flavor, device, filters: readFlavorFilters(productKind, params) };
}

// The same captured page on the other device, preferring a section of the same page type, then the
// same section number, then its first section. Null when that page was not captured (or is not in
// the public sample) on the other device.
export function counterpartOf(screen: ScreenResult, device: Device = otherDevice(screen.viewport)) {
  const source = query.getScreenSource({ access: ACCESS, id: screen.id });
  const sections = query.searchScreens({ access: ACCESS, kind: source.kind, product: screen.product, viewport: device, limit: 100 }).results
    .map((candidate) => ({ candidate, source: query.getScreenSource({ access: ACCESS, id: candidate.id }) }))
    .filter((entry) => entry.source.pagePath === source.pagePath)
    .sort((a, b) => a.source.section - b.source.section);
  const sameFlavor = sections.filter((entry) => entry.candidate.flavor === screen.flavor);
  const pick = sameFlavor.find((entry) => entry.source.section === source.section) ?? sameFlavor[0]
    ?? sections.find((entry) => entry.source.section === source.section) ?? sections[0];
  return pick?.candidate ?? null;
}

export function screenHref(screenId: string, context: BrowseContext) {
  const params = new URLSearchParams();
  // Website is the kind when the address names none.
  if (context.productKind !== 'website') params.set('kind', context.productKind);
  if (context.kind === 'flavor' && context.filters.product) params.set('product', context.filters.product);
  if (context.kind !== 'flavor') params.set('in', context.kind);
  if (context.kind === 'product') params.set('month', context.month);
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
  // A Product page shows one page type at a time: return to the Screen's own.
  const list = context.kind === 'product' ? withItem(listHref(context), query.getScreen({ access: ACCESS, id: screenId }).flavor) : listHref(context);
  return list + anchor;
}

export function listHref(context: BrowseContext) {
  if (context.kind === 'flavor') return flavorHref(context.productKind, context.flavorId, context.device, context.filters);
  if (context.kind === 'product') return productHref(context.productKind, context.productId, context.device, context.month);
  const flow = query.getFlow({ access: ACCESS, id: context.flowId });
  return flowHref(context.productKind, flow, context.device);
}

export function contextLabel(context: BrowseContext) {
  if (context.kind === 'product') return query.getProduct({ access: ACCESS, id: context.productId }).name;
  if (context.kind === 'flow') return query.getFlow({ access: ACCESS, id: context.flowId }).name;
  const parts = [flavorTitle(query.getFlavor({ access: ACCESS, id: context.flavorId }))];
  if (context.filters.product) parts.push(query.getProduct({ access: ACCESS, id: context.filters.product }).name);
  return parts.join(' · ');
}
