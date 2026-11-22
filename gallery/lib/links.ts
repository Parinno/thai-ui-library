// Addresses inside the gallery. Plain functions with no library access, so client components can use them too.
import { type Device, withDevice } from './device-mode';
import type { Kind } from './product-kinds';

export type FlavorFilters = { product?: string };

// Desktop or Mobile is chosen only on a Website Product's page, so only addresses inside it carry it.
function inProduct(productKind: Kind, href: string, device: Device) {
  return productKind === 'website' ? withDevice(href, device) : href;
}

export type KindFilters = { category?: string };

// Query values go in a named object: a Device is a string too, and a bare string argument once took one
// as the category (/ redirected to /website?category=desktop).
export function kindHref(productKind: Kind, filters: KindFilters = {}) {
  return `/${productKind}${filters.category ? `?category=${encodeURIComponent(filters.category)}` : ''}`;
}

export function patternsHref(productKind: Kind) {
  return `/${productKind}/patterns`;
}

export function flavorHref(productKind: Kind, flavorId: string, filters: FlavorFilters = {}) {
  const params = new URLSearchParams();
  if (filters.product) params.set('product', filters.product);
  const search = params.toString();
  return `/${productKind}/patterns/${encodeURIComponent(flavorId)}${search ? `?${search}` : ''}`;
}

// A Product's page for one capture month; without a month, the address that redirects to the latest.
export function productHref(productKind: Kind, productId: string, device: Device, month?: string) {
  return inProduct(productKind, `/${productKind}/${encodeURIComponent(productId)}${month ? `/${month}` : ''}`, device);
}

export function productPatternsHref(productKind: Kind, productId: string, month: string, device: Device) {
  return inProduct(productKind, `/${productKind}/${encodeURIComponent(productId)}/${month}/patterns`, device);
}

export function productFlowsHref(productKind: Kind, productId: string, month: string, device: Device) {
  return inProduct(productKind, `/${productKind}/${encodeURIComponent(productId)}/${month}/flows`, device);
}

// A Product page's tree selects its item with ?item=. The item keeps whatever else the address carries.
export function withItem(href: string, item: string) {
  const [path, search = ''] = href.split('?');
  const params = new URLSearchParams(search);
  params.set('item', item);
  return `${path}?${params.toString()}`;
}

// A Flow is an item of its Product's Flows tab.
export function flowHref(productKind: Kind, flow: { id: string; productId: string; month: string }, device: Device) {
  return withItem(productFlowsHref(productKind, flow.productId, flow.month, device), flow.id);
}

export function flowsHref(productKind: Kind) {
  return `/${productKind}/flows`;
}

export function flowNameHref(productKind: Kind, name: string) {
  return `/${productKind}/flows/${encodeURIComponent(name)}`;
}
