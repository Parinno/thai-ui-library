import { ACCESS, query } from './library';

const SAMPLE_SIZE = 8;

// One Screen from each Product in turn, alternating desktop and mobile, so the sample is not one site.
export function homeSample() {
  const sample = [];
  const products = query.listProducts({ access: ACCESS });
  for (const [index, product] of products.entries()) {
    const preferred = index % 2 === 0 ? 'desktop' : 'mobile';
    const [match] = query.searchScreens({ access: ACCESS, product: product.id, viewport: preferred, limit: 1 }).results;
    const [any] = match ? [match] : query.searchScreens({ access: ACCESS, product: product.id, limit: 1 }).results;
    sample.push(any);
    if (sample.length === SAMPLE_SIZE) break;
  }
  return sample;
}
