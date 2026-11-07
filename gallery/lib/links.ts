// Addresses inside the gallery. Plain functions with no library access, so client components can use them too.
import { type Device, withDevice } from './device-mode';
import type { Kind } from './product-kinds';

export type FlavorFilters = { product?: string };

// Only Website has a width choice, so only Website addresses carry it.
function inKind(productKind: Kind, href: string, device: Device) {
  return productKind === 'website' ? withDevice(href, device) : href;
}

export function kindHref(productKind: Kind, device: Device, category?: string) {
  return inKind(productKind, `/${productKind}${category ? `?category=${encodeURIComponent(category)}` : ''}`, device);
}

export function pageTypesHref(productKind: Kind, device: Device) {
  return inKind(productKind, `/${productKind}/page-types`, device);
}

export function flavorHref(productKind: Kind, flavorId: string, device: Device, filters: FlavorFilters = {}) {
  const params = new URLSearchParams();
  if (filters.product) params.set('product', filters.product);
  const search = params.toString();
  return inKind(productKind, `/${productKind}/page-types/${encodeURIComponent(flavorId)}${search ? `?${search}` : ''}`, device);
}

// A Product's page for one capture month; without a month, the address that redirects to the latest.
export function productHref(productKind: Kind, productId: string, device: Device, month?: string) {
  return inKind(productKind, `/${productKind}/${encodeURIComponent(productId)}${month ? `/${month}` : ''}`, device);
}

export function productFlowsHref(productKind: Kind, productId: string, month: string, device: Device) {
  return inKind(productKind, `/${productKind}/${encodeURIComponent(productId)}/${month}/flows`, device);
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

export function flowsHref(productKind: Kind, device: Device) {
  return inKind(productKind, `/${productKind}/flows`, device);
}

export function flowNameHref(productKind: Kind, name: string, device: Device) {
  return inKind(productKind, `/${productKind}/flows/${encodeURIComponent(name)}`, device);
}
