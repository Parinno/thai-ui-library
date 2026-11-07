import { ACCESS, query } from './library';
import { isCaptureProblem, isFeaturable } from './capture-flags';

const SAMPLE_SIZE = 12;

// One Screen from each Product in turn, alternating desktop and mobile, so the sample is not one site.
// Captures that show a block page, a blank page or a covering popup are never featured here.
export function homeSample() {
  const sample = [];
  const products = query.listProducts({ access: ACCESS });
  for (const [index, product] of products.entries()) {
    const featurable = query.searchScreens({ access: ACCESS, product: product.id, limit: 100 }).results
      .filter((screen) => !isCaptureProblem(screen.flavor) && isFeaturable(screen.id));
    const preferred = index % 2 === 0 ? 'desktop' : 'mobile';
    const pick = featurable.find((screen) => screen.viewport === preferred) ?? featurable[0];
    if (pick) sample.push(pick);
    if (sample.length === SAMPLE_SIZE) break;
  }
  return sample;
}
