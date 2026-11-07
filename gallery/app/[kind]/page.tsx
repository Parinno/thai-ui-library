import type { Metadata } from 'next';
import Link from 'next/link';
import FilterGroup from '@/components/filter-group';
import ProductCard from '@/components/product-card';
import { otherDevice, readDevice } from '@/lib/device-mode';
import { kindOrNotFound } from '@/lib/kind-route';
import { kindHref } from '@/lib/links';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { productSummaries } from '@/lib/product-previews';
import { categoryName, count, viewportLabel } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const kind = kindOrNotFound((await params).kind);
  return {
    title: `${kindLabel[kind]} Products`,
    description: `Thai ${kindLabel[kind]} Products in the Thai UI reference library, with their Screens`,
    alternates: { canonical: `/${kind}` },
  };
}

// A Product Kind's home: its Products, filterable by category.
export default async function KindPage({ params, searchParams }: Props) {
  const kind = kindOrNotFound((await params).kind);
  const search = await searchParams;
  const device = kindDevice(kind, readDevice(search));
  const all = productSummaries(kind, device);
  const categories = [...new Set(all.map((product) => product.category).filter((category): category is string => category !== null))].sort();
  const asked = Array.isArray(search.category) ? search.category[0] : search.category;
  const category = asked !== undefined && categories.includes(asked) ? asked : undefined;
  const shown = category === undefined ? all : all.filter((product) => product.category === category);
  const other = otherDevice(device);
  const otherCount = kind === 'website' ? productSummaries(kind, other).length : 0;

  return (
    <div className="wrap page">
      <header className="page-head">
        <h1>{kindLabel[kind]}</h1>
        {all.length > 0 ? <p className="page-lead data">{count(all.length)} {all.length === 1 ? 'Product' : 'Products'}</p> : null}
      </header>

      {all.length === 0 ? (
        <div className="empty">
          <p>{kind === 'website' ? `No Products with ${viewportLabel[device]} Screens yet` : `No ${kindLabel[kind]} Products yet`}</p>
          {otherCount > 0 ? <Link href={kindHref(kind, other)} className="button button-quiet">Show {viewportLabel[other]} Screens</Link> : null}
        </div>
      ) : (
        <>
          {categories.length > 1 ? (
            <section className="filters" aria-label="Filter Products">
              <FilterGroup
                label="Category"
                options={[
                  { label: 'All', count: all.length, href: kindHref(kind, device), isCurrent: category === undefined },
                  ...categories.map((name) => ({
                    label: categoryName(name) ?? name,
                    count: all.filter((product) => product.category === name).length,
                    href: kindHref(kind, device, name),
                    isCurrent: category === name,
                  })),
                ]}
              />
            </section>
          ) : null}
          <ul className="flavor-grid">
            {shown.map((product, index) => (
              <li key={product.id}><ProductCard product={product} priority={index < 6} /></li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
