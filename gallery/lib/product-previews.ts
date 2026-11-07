import { ACCESS, query } from './library';
import { isCaptureProblem, isFeaturable } from './capture-flags';
import { cropPosition } from './representative-crops';
import { flavorPreviewFrame } from './tile-frames';
import type { ScreenResult } from '../../src/library-query.mjs';
import type { Device } from './device-mode';
import type { Kind } from './product-kinds';

export type ProductSummary = {
  id: string;
  productKind: Kind;
  device: Device;
  name: string;
  domain: string;
  category: string | null;
  screenCount: number;
  preview: { src: string; width: number; height: number; position: string } | null;
};

// The Products that have Screens of one Product Kind on one device, each with its count there and the
// first Screen not showing a capture problem, a popup or heavy blur. Most Screens first.
export function productSummaries(productKind: Kind, device: Device): ProductSummary[] {
  return query.listProducts({ access: ACCESS, kind: productKind })
    .map((product) => ({ product, sample: query.searchScreens({ access: ACCESS, kind: productKind, product: product.id, viewport: device, limit: 100 }) }))
    .filter(({ sample }) => sample.total > 0)
    .map(({ product, sample }) => {
      const pick = sample.results.find((screen) => !isCaptureProblem(screen.flavor) && isFeaturable(screen.id)) ?? sample.results[0];
      const size = query.getScreenSize({ access: ACCESS, id: pick.id });
      return {
        id: product.id,
        productKind,
        device,
        name: product.name,
        domain: product.domain,
        category: product.category,
        screenCount: sample.total,
        preview: {
          src: pick.imageUrl,
          width: size.width,
          height: size.height,
          position: cropPosition(pick.id, size, flavorPreviewFrame[device].heightPerWidth),
        },
      };
    })
    .sort((a, b) => b.screenCount - a.screenCount || a.name.localeCompare(b.name));
}

// The Screen that stands for a Product's page header: the first not showing a capture problem, a popup
// or heavy blur, cropped to a square.
export function productMark(screens: ScreenResult[]) {
  const pick = screens.find((screen) => !isCaptureProblem(screen.flavor) && isFeaturable(screen.id)) ?? screens[0];
  if (!pick) return null;
  const size = query.getScreenSize({ access: ACCESS, id: pick.id });
  return { src: pick.imageUrl, width: size.width, height: size.height, position: cropPosition(pick.id, size, 1) };
}
