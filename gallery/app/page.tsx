import Link from 'next/link';
import FlavorCard from '@/components/flavor-card';
import RailFocus from '@/components/rail-focus';
import ScreenGrid from '@/components/screen-grid';
import { ACCESS, query } from '@/lib/library';
import { flavorsHref, productHref } from '@/lib/browse-context';
import { readDevice } from '@/lib/device-mode';
import { flavorSummaries } from '@/lib/flavor-previews';
import { homeSample } from '@/lib/home-sample';
import { count, deviceScreensLabel, screensLabel } from '@/lib/words';

const FLAVOR_RAIL_SIZE = 12;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// Discovery surfaces on the chosen device, reference first: page types, one page from each product,
// then products.
export default async function HomePage({ searchParams }: Props) {
  const device = readDevice(await searchParams);
  const flavors = flavorSummaries(device);
  const products = query.listProducts({ access: ACCESS })
    .map((product) => ({ ...product, screenCount: query.searchScreens({ access: ACCESS, product: product.id, viewport: device, limit: 1 }).total }))
    .filter((product) => product.screenCount > 0);
  const screenCount = flavors.reduce((sum, flavor) => sum + flavor.screenCount, 0);
  const sample = homeSample(device);
  const railFlavors = flavors.filter((flavor) => !flavor.isCaptureProblem && flavor.preview).slice(0, FLAVOR_RAIL_SIZE);

  return (
    <>
      <RailFocus />
      <section className="wrap intro">
        <h1>Screens from Thai digital products, sorted by page type</h1>
        <p className="intro-counts data">
          {deviceScreensLabel(screenCount, device)} · {count(products.length)} products · {count(flavors.length)} page types
        </p>
      </section>

      {railFlavors.length > 0 ? (
        <section className="rail" aria-labelledby="rail-flavors">
          <div className="wrap">
            <div className="section-head">
              <h2 id="rail-flavors">Page types</h2>
              <Link href={flavorsHref(device)} className="text-link">All {count(flavors.length)} page types</Link>
            </div>
            <ul className="flavor-grid is-rail">
              {railFlavors.map((flavor, index) => (
                <li key={flavor.id}><FlavorCard flavor={flavor} priority={index < 6} /></li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section className="rail" aria-labelledby="rail-sample">
        <div className="wrap">
          <div className="section-head">
            <h2 id="rail-sample">A page from each product</h2>
          </div>
          {sample.length === 0
            ? <p className="empty">The library has no Screens yet.</p>
            : <ScreenGrid screens={sample} context={{ kind: 'home', device }} priorityCount={0} asRail />}
        </div>
      </section>

      {products.length > 0 ? (
        <section className="rail" aria-labelledby="rail-products">
          <div className="wrap">
            <div className="section-head">
              <h2 id="rail-products">Products</h2>
            </div>
            <ul className="product-list">
              {products.map((product) => (
                <li key={product.id}>
                  <Link href={productHref(product.id, device)}>
                    <span>{product.name}</span>
                    <span className="data">{screensLabel(product.screenCount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
    </>
  );
}
