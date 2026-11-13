import { ACCESS, EVERY_SCREEN, listImageUrlFor, query } from './library';
import { isCaptureProblem, isFeaturable } from './capture-flags';
import { cropPosition, flavorPreviews } from './representative-crops';
import { flavorPreviewFrame } from './tile-frames';
import type { Device } from './device-mode';
import type { Kind } from './product-kinds';
import { flavorTitle } from './words';

export type FlavorSummary = {
  id: string;
  productKind: Kind;
  device: Device;
  title: string;
  thai: string | null;
  sectionCount: number;
  productCount: number | null; // how many Products have it
  isCaptureProblem: boolean;
  preview: { src: string; width: number; height: number; position: string } | null;
};

// The patterns that have Screens of one Product Kind on one device, each with its count on that device and the Screen
// that stands for it there: the hand-picked one if it is among that device's Screens, otherwise the
// first featurable one. Capture problems get no preview. Most Screens first.
export function flavorSummaries(productKind: Kind, device: Device): FlavorSummary[] {
  return query.listFlavors({ access: ACCESS })
    .map((flavor) => ({ flavor, sample: query.searchSections({ access: ACCESS, kind: productKind, flavor: flavor.id, viewport: device, limit: EVERY_SCREEN }) }))
    .filter(({ sample }) => sample.total > 0)
    .sort((a, b) => b.sample.total - a.sample.total)
    .map(({ flavor, sample }) => {
      const { results } = sample;
      const problem = isCaptureProblem(flavor.id);
      const pick = problem ? undefined
        : results.find((result) => result.id === flavorPreviews[flavor.id]?.screen)
          ?? results.find((result) => isFeaturable(result.id))
          ?? results[0];
      const size = pick ? query.getSectionSize({ access: ACCESS, id: pick.id }) : null;
      return {
        id: flavor.id,
        productKind,
        device,
        title: flavorTitle(flavor),
        thai: flavor.nameTh, // not shown, but still matched by the finder
        sectionCount: sample.total,
        productCount: results.length === sample.total ? new Set(results.map((result) => result.product)).size : null,
        isCaptureProblem: problem,
        preview: pick && size ? {
          src: listImageUrlFor(pick),
          width: size.width,
          height: size.height,
          position: cropPosition(pick.id, size, flavorPreviewFrame[device].heightPerWidth),
        } : null,
      };
    });
}
