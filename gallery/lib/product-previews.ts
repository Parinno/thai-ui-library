import { ACCESS, EVERY_SCREEN, listImageUrlFor, query } from './library';
import { isCaptureProblem, isFeaturable } from './capture-flags';
import { cropPosition } from './representative-crops';
import { flavorPreviewFrame } from './tile-frames';
import type { Device } from './device-mode';
import type { Kind } from './product-kinds';

export type ProductSummary = {
  id: string;
  productKind: Kind;
  device: Device;
  name: string;
  domain: string;
  category: string | null;
  iconUrl: string | null;
  iconWidth: number | null;
  iconHeight: number | null;
  pageCount: number;
  preview: { src: string; width: number; height: number; position: string } | null;
};

// The Products that have Screens of one Product Kind on one device, each with its count there and the
// first Screen not showing a capture problem, a popup or heavy blur. Most Screens first.
export function productSummaries(productKind: Kind, device: Device): ProductSummary[] {
  return query.listProducts({ access: ACCESS, kind: productKind })
    .map((product) => ({ product, sample: query.searchSections({ access: ACCESS, kind: productKind, product: product.id, viewport: device, limit: EVERY_SCREEN }), pages: query.listScreens({ access: ACCESS, kind: productKind, product: product.id, viewport: device }) }))
    .filter(({ sample }) => sample.total > 0)
    .map(({ product, sample, pages }) => {
      const pick = sample.results.find((screen) => !isCaptureProblem(screen.flavor) && isFeaturable(screen.id)) ?? sample.results[0];
      const size = query.getSectionSize({ access: ACCESS, id: pick.id });
      return {
        id: product.id,
        productKind,
        device,
        name: product.name,
        domain: product.domain,
        category: product.category,
        iconUrl: product.iconUrl,
        iconWidth: product.iconWidth,
        iconHeight: product.iconHeight,
        pageCount: pages.length,
        preview: {
          src: listImageUrlFor(pick),
          width: size.width,
          height: size.height,
          position: cropPosition(pick.id, size, flavorPreviewFrame[device].heightPerWidth),
        },
      };
    })
    .sort((a, b) => b.pageCount - a.pageCount || a.name.localeCompare(b.name));
}
