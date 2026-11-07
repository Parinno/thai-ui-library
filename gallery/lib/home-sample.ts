import { ACCESS, query } from './library';
import { isCaptureProblem, isFeaturable } from './capture-flags';
import type { Device } from './device-mode';

const SAMPLE_SIZE = 12;

// One Screen from each Product on the chosen device, so the sample is not one site.
// Captures that show a block page, a blank page or a covering popup are never featured here.
export function homeSample(device: Device) {
  const sample = [];
  for (const product of query.listProducts({ access: ACCESS })) {
    const pick = query.searchScreens({ access: ACCESS, product: product.id, viewport: device, limit: 100 }).results
      .find((screen) => !isCaptureProblem(screen.flavor) && isFeaturable(screen.id));
    if (pick) sample.push(pick);
    if (sample.length === SAMPLE_SIZE) break;
  }
  return sample;
}
