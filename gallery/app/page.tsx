import Link from 'next/link';
import TaskCard from '@/components/task-card';
import { ACCESS, query } from '@/lib/library';
import { flavorsHref, productHref } from '@/lib/browse-context';
import { readDevice } from '@/lib/device-mode';
import { flavorSummaries } from '@/lib/flavor-previews';
import { groupPageTypes } from '@/lib/page-type-groups';
import { count, deviceScreensLabel, screensLabel } from '@/lib/words';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// The way in on the chosen device: page types gathered by task, then products.
export default async function HomePage({ searchParams }: Props) {
  const device = readDevice(await searchParams);
  const flavors = flavorSummaries(device);
  const tasks = groupPageTypes(flavors.filter((flavor) => !flavor.isCaptureProblem));
  const products = query.listProducts({ access: ACCESS })
    .map((product) => ({ ...product, screenCount: query.searchScreens({ access: ACCESS, product: product.id, viewport: device, limit: 1 }).total }))
    .filter((product) => product.screenCount > 0);
  const screenCount = flavors.reduce((sum, flavor) => sum + flavor.screenCount, 0);

  return (
    <>
      <section className="wrap intro">
        <h1>Screens from Thai digital products, sorted by page type</h1>
        <p className="intro-counts data">
          <span className="nowrap">{deviceScreensLabel(screenCount, device)}</span>{' '}
          <span className="nowrap">· {count(products.length)} products</span>
        </p>
      </section>

      {tasks.length > 0 ? (
        <section className="rail" aria-labelledby="home-tasks">
          <div className="wrap">
            <div className="section-head">
              <h2 id="home-tasks">Page types by task</h2>
              <Link href={flavorsHref(device)} className="text-link">All {count(flavors.length)} page types</Link>
            </div>
            <ul className="flavor-grid task-grid">
              {tasks.map((task, index) => (
                <li key={task.id}><TaskCard id={task.id} title={task.title} flavors={task.flavors} priority={index < 4} /></li>
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <p className="wrap empty">The library has no Screens yet.</p>
      )}

      {products.length > 0 ? (
        <section className="rail" aria-labelledby="home-products">
          <div className="wrap">
            <div className="section-head">
              <h2 id="home-products">Products</h2>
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
