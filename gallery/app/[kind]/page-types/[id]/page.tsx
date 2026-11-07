import type { Metadata } from 'next';
import Link from 'next/link';
import ScreenGrid from '@/components/screen-grid';
import PublicLimit from '@/components/public-limit';
import FilterGroup, { type FilterOption } from '@/components/filter-group';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { applyFlavorFilters, flavorSample, readFlavorFilters } from '@/lib/browse-context';
import { flavorHref, pageTypesHref, type FlavorFilters } from '@/lib/links';
import { isCaptureProblem } from '@/lib/capture-flags';
import { otherDevice, readDevice } from '@/lib/device-mode';
import { kindOrNotFound } from '@/lib/kind-route';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { pageCount } from '@/lib/page-groups';
import { count, flavorTitle, fromPagesLabel, kindScreensLabel, screensLabel, viewportLabel, widthWord } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind: kindName, id } = await params;
  const kind = kindOrNotFound(kindName);
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  return {
    title: `${flavorTitle(flavor)} — Thai ${kindLabel[kind]} Screens`,
    description: `${flavorTitle(flavor)} examples from Thai ${kindLabel[kind]} Products: ${screensLabel(flavor.screenCount)} in the library`,
    // Filtered views repeat the same Screens; point search engines at the plain page.
    alternates: { canonical: `/${kind}/page-types/${encodeURIComponent(id)}` },
  };
}

// One page type on one device. The device comes from the address (Mobile unless it says Desktop);
// the Product filter narrows that device's public sample.
export default async function FlavorPage({ params, searchParams }: Props) {
  const { kind: kindName, id } = await params;
  const kind = kindOrNotFound(kindName);
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  const search = await searchParams;
  const device = kindDevice(kind, readDevice(search));
  const other = otherDevice(device);
  const filters = readFlavorFilters(kind, search);
  const { total, results: sample } = flavorSample(kind, id, device);
  const otherTotal = kind === 'website' ? flavorSample(kind, id, other).total : 0;
  const shown = applyFlavorFilters(sample, filters);
  const isFiltered = filters.product !== undefined;
  const hrefFor = (next: FlavorFilters) => flavorHref(kind, id, device, next);

  // Options come from this device's public sample.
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
        <Link href={pageTypesHref(kind, device)}>Page types</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{flavorTitle(flavor)}</span>
      </nav>
      <header className="page-head">
        <h1>{flavorTitle(flavor)}</h1>
        <p className="page-lead data">
          {total === 0
            ? `No ${widthWord(kind, device)}Screens`
            : `${kindScreensLabel(kind, total, device)}${total > sample.length ? ` · ${count(sample.length)} public` : ''}${fromPagesLabel(pageCount(sample))}`}
        </p>
      </header>

      {total === 0 ? (
        <div className="empty">
          <p>{flavorTitle(flavor)} has no {widthWord(kind, device)}Screens yet{otherTotal > 0 ? `; it has ${kindScreensLabel(kind, otherTotal, other)}` : ''}.</p>
          {otherTotal > 0 ? <Link href={flavorHref(kind, id, other)} className="button button-quiet">Show {viewportLabel[other]} Screens</Link> : null}
        </div>
      ) : (
        <>
          {productIds.length > 1 ? (
            <section className="filters" aria-label="Filter Screens">
              <FilterGroup label="Product" options={productOptions} />
            </section>
          ) : null}

          {isCaptureProblem(id) ? (
            <p className="capture-note">These captures got a block page or an empty page instead of the product’s own design.</p>
          ) : null}

          {/* Says how many match once a filter is on; the heading already gives the total. */}
          <div className={`results-bar${isFiltered ? '' : ' is-quiet'}`}>
            <p aria-live="polite" className="data">
              {isFiltered ? `${count(shown.length)} of ${kindScreensLabel(kind, sample.length, device)}` : ''}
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

          {total > sample.length ? (
            <PublicLimit
              title={`Public sample: ${count(sample.length)} of ${kindScreensLabel(kind, total, device)}`}
              detail="The rest is for members. Membership is not open yet."
            />
          ) : null}
        </>
      )}
    </div>
  );
}
