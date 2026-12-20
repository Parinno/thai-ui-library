import { notFound } from 'next/navigation';
import { ACCESS, openLibrary, orNotFound, query } from './library';
import { kindOrNotFound } from './kind-route';
import type { Kind } from './product-kinds';

// A Product page's address names a Kind, a Product and a capture month. Each must exist together:
// the Product has Screens of that Kind, captured by that month. Anything else is a missing page.
export async function readProductRoute(params: { kind: string; productId: string; month: string }) {
  const kind: Kind = kindOrNotFound(params.kind);
  const productId = decodeURIComponent(params.productId);
  await openLibrary();
  const product = orNotFound(() => query.getProduct({ access: ACCESS, id: productId, kind }));
  const months = query.listProductMonths({ access: ACCESS, id: productId, kind });
  if (!months.includes(params.month)) notFound();
  return { kind, product, months, month: params.month };
}
