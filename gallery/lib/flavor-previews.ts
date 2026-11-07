import { ACCESS, query } from './library';
import { isCaptureProblem, isFeaturable } from './capture-flags';
import { cropPosition, flavorPreviews } from './representative-crops';
import { flavorPreviewFrame } from './tile-frames';
import { flavorTitle } from './words';

export type FlavorSummary = {
  id: string;
  title: string;
  thai: string | null;
  screenCount: number;
  productCount: number | null; // only when the whole page type is in the public sample
  isCaptureProblem: boolean;
  preview: { src: string; width: number; height: number; position: string } | null;
};

// A page type with the Screen that stands for it: the hand-picked one if it is still in the public
// sample, otherwise the first featurable one. Capture problems get no preview.
export function flavorSummaries(): FlavorSummary[] {
  return [...query.listFlavors({ access: ACCESS })]
    .sort((a, b) => b.screenCount - a.screenCount)
    .map((flavor) => {
      const { results } = query.searchScreens({ access: ACCESS, flavor: flavor.id, limit: 100 });
      const problem = isCaptureProblem(flavor.id);
      const pick = problem ? undefined
        : results.find((result) => result.id === flavorPreviews[flavor.id]?.screen)
          ?? results.find((result) => isFeaturable(result.id))
          ?? results[0];
      const size = pick ? query.getScreenSize({ access: ACCESS, id: pick.id }) : null;
      return {
        id: flavor.id,
        title: flavorTitle(flavor),
        thai: flavor.nameTh, // not shown, but still matched by the finder
        screenCount: flavor.screenCount,
        productCount: results.length === flavor.screenCount ? new Set(results.map((result) => result.product)).size : null,
        isCaptureProblem: problem,
        preview: pick && size ? {
          src: pick.imageUrl,
          width: size.width,
          height: size.height,
          position: cropPosition(pick.id, size, flavorPreviewFrame.heightPerWidth),
        } : null,
      };
    });
}
