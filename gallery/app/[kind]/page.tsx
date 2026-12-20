import type { Metadata } from 'next';
import FilterGroup from '@/components/filter-group';
import { KindIcon } from '@/components/icons';
import ProductCard from '@/components/product-card';
import { DEFAULT_DEVICE } from '@/lib/device-mode';
import { kindOrNotFound } from '@/lib/kind-route';
import { openLibrary } from '@/lib/library';
import { kindHref } from '@/lib/links';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { productSummaries } from '@/lib/product-previews';
import { categoryName, count } from '@/lib/words';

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
  const device = kindDevice(kind, DEFAULT_DEVICE);
  await openLibrary();
  const all = productSummaries(kind, device);
  const categories = [...new Set(all.map((product) => product.category).filter((category): category is string => category !== null))].sort();
  const asked = Array.isArray(search.category) ? search.category[0] : search.category;
  const category = asked !== undefined && categories.includes(asked) ? asked : undefined;
  const shown = category === undefined ? all : all.filter((product) => product.category === category);

  return (
    <div className="wrap page">
      <header className="page-head catalogue-head product-intro">
        {kind === 'website' ? (
          <h1 className="website-title">Thai <br />web<span className="visually-hidden">sites</span><PixelSites /></h1>
        ) : <h1>Thai <br />{kindLabel[kind].toLowerCase()}s</h1>}
        <p className="catalogue-description">Browse real screens from Thai {kindLabel[kind].toLowerCase()}s. Compare layouts, spot common patterns, and follow user flows step by step.</p>
        {all.length > 0 ? <p className="data"><KindIcon kind={kind} />{count(all.length)} {all.length === 1 ? 'Product' : 'Products'}</p> : null}
      </header>

      {all.length === 0 ? (
        <p className="empty">No {kindLabel[kind]} Products yet</p>
      ) : (
        <>
          {categories.length > 1 ? (
            <section className="filters" aria-label="Filter Products">
              <FilterGroup
                label="Category"
                options={[
                  { label: 'All', count: all.length, href: kindHref(kind), isCurrent: category === undefined },
                  ...categories.map((name) => ({
                    label: categoryName(name) ?? name,
                    count: all.filter((product) => product.category === name).length,
                    href: kindHref(kind, name),
                    isCurrent: category === name,
                  })),
                ]}
              />
              <p className="result-count data" aria-live="polite"><span key={category}>{count(shown.length)} {shown.length === 1 ? 'result' : 'results'}</span></p>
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

// Stroke rectangles on a 12-unit grid, staggered across the word.
const s = [[1,4,5,1], [0,5,1,2], [1,7,4,1], [5,8,1,3], [0,11,5,1]];
const strokes = [
  ...s,
  [7.5,1,1,1], [7.5,4,1,8],
  [11,2,1,9], [10,4,5,1], [12,11,3,1],
  [17.5,4,4,1], [16.5,5,1,6], [21.5,5,1,3], [17.5,7,4,1], [17.5,11,5,1],
  ...s.map(([x,y,w,h]) => [x+24,y,w,h]),
];

function PixelSites() {
  return (
    <svg aria-hidden="true" viewBox="-0.4 0 30.8 12.4" fill="currentColor" stroke="currentColor" strokeWidth=".55">
      {strokes.map(([x, y, width, height], index) => (
        <rect key={index} x={x} y={y} width={width} height={height}
          style={{ animationDelay: `${(index * 7) % strokes.length * 100}ms` }} />
      ))}
    </svg>
  );
}
