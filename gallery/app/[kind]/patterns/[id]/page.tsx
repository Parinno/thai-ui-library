import type { Metadata } from 'next';
import Link from 'next/link';
import ScreenGrid from '@/components/screen-grid';
import FilterGroup, { type FilterOption } from '@/components/filter-group';
import { ACCESS, openLibrary, orNotFound, query } from '@/lib/library';
import { applyFlavorFilters, flavorSample, readFlavorFilters } from '@/lib/browse-context';
import { flavorHref, patternsHref, type FlavorFilters } from '@/lib/links';
import { isCaptureProblem } from '@/lib/capture-flags';
import { DEFAULT_DEVICE } from '@/lib/device-mode';
import { kindOrNotFound } from '@/lib/kind-route';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { pageCount } from '@/lib/page-groups';
import { count, flavorTitle, fromPagesLabel, kindSectionsLabel, sectionsLabel, widthWord } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind: kindName, id } = await params;
  const kind = kindOrNotFound(kindName);
  await openLibrary();
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  return {
    title: `${flavorTitle(flavor)} — Thai ${kindLabel[kind]} Sections`,
    description: `${flavorTitle(flavor)} examples from Thai ${kindLabel[kind]} Products: ${sectionsLabel(flavor.sectionCount)} in the library`,
    // Filtered views repeat the same Sections; point search engines at the plain page.
    alternates: { canonical: `/${kind}/patterns/${encodeURIComponent(id)}` },
  };
}

// One pattern across Products, shown at Desktop size. The Product filter narrows it.
export default async function FlavorPage({ params, searchParams }: Props) {
  const { kind: kindName, id } = await params;
  const kind = kindOrNotFound(kindName);
  await openLibrary();
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  const search = await searchParams;
  const device = kindDevice(kind, DEFAULT_DEVICE);
  const filters = readFlavorFilters(kind, search);
  const { total, results: sample } = flavorSample(kind, id, device);
  const shown = applyFlavorFilters(sample, filters);
  const isFiltered = filters.product !== undefined;
  const hrefFor = (next: FlavorFilters) => flavorHref(kind, id, next);

  // Options come from this pattern's Sections.
  const productIds = [...new Set(sample.map((screen) => screen.product))];
  const productOptions: FilterOption[] = [
    { label: 'All products', count: sample.length, href: hrefFor({}), isCurrent: !filters.product },
    ...productIds.map((productId) => ({
      label: query.getProduct({ access: ACCESS, id: productId }).name,
      count: applyFlavorFilters(sample, { product: productId }).length,
      href: hrefFor({ product: productId }),
      isCurrent: filters.product === productId,
    })),
  ];

  return (
    <div className="wrap page">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href={patternsHref(kind)}>Patterns</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{flavorTitle(flavor)}</span>
      </nav>
      <header className="page-head">
        <h1>{flavorTitle(flavor)}</h1>
        <p className="page-lead data">
          {total === 0
            ? `No ${widthWord(kind, device)}Sections`
            : `${kindSectionsLabel(kind, total, device)}${fromPagesLabel(pageCount(sample))}`}
        </p>
      </header>

      {total === 0 ? (
        <div className="empty">
          <p>{flavorTitle(flavor)} has no {widthWord(kind, device)}Screens yet.</p>
        </div>
      ) : (
        <>
          {productIds.length > 1 ? (
            <section className="filters" aria-label="Filter Sections">
              <FilterGroup label="Product" options={productOptions} />
            </section>
          ) : null}

          {isCaptureProblem(id) ? (
            <p className="capture-note">These captures got an empty page instead of the product’s own design.</p>
          ) : null}

          {/* Says how many match once a filter is on; the heading already gives the total. */}
          <div className={`results-bar${isFiltered ? '' : ' is-quiet'}`}>
            <p aria-live="polite" className="data">
              {isFiltered ? `${count(shown.length)} of ${kindSectionsLabel(kind, sample.length, device)}` : ''}
            </p>
            {isFiltered ? <Link href={hrefFor({})} className="text-link" scroll={false} replace>Clear filter</Link> : null}
          </div>

          {shown.length === 0 ? (
            <div className="empty">
              <p>No {widthWord(kind, device)}Screens from this product.</p>
              <Link href={hrefFor({})} className="button button-quiet" scroll={false} replace>Clear filter</Link>
            </div>
          ) : (
            <ScreenGrid screens={shown} context={{ kind: 'flavor', productKind: kind, flavorId: id, device, filters }} />
          )}

        </>
      )}
    </div>
  );
}
