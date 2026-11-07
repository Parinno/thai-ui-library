import type { Metadata } from 'next';
import Link from 'next/link';
import ScreenGrid from '@/components/screen-grid';
import PublicLimit from '@/components/public-limit';
import SelectedInView from '@/components/selected-in-view';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { applyFlavorFilters, flavorHref, flavorSample, flavorsHref, readFlavorFilters, type FlavorFilters } from '@/lib/browse-context';
import { isCaptureProblem } from '@/lib/capture-flags';
import { otherDevice, readDevice } from '@/lib/device-mode';
import { pageCount } from '@/lib/page-groups';
import { count, deviceScreensLabel, flavorTitle, fromPagesLabel, screensLabel, viewportLabel } from '@/lib/words';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  return {
    title: `${flavorTitle(flavor)} — Thai UI Screens`,
    description: `${flavorTitle(flavor)} examples from Thai digital products: ${screensLabel(flavor.screenCount)} in the library`,
    // Filtered views repeat the same Screens; point search engines at the plain page.
    alternates: { canonical: `/flavors/${encodeURIComponent(id)}` },
  };
}

type Option = { label: string; count: number; filters: FlavorFilters; isCurrent: boolean };

// One row of options. On phones it scrolls sideways instead of wrapping, so it stays one line tall.
function FilterGroup({ label, options, href }: { label: string; options: Option[]; href: (filters: FlavorFilters) => string }) {
  return (
    <div className="filter-group" role="group" aria-label={label}>
      <span className="filter-label" aria-hidden="true">{label}</span>
      <ul className="filter-options">
        {options.map((option) => (
          <li key={option.label}>
            <Link
              href={href(option.filters)}
              className="filter-option"
              aria-current={option.isCurrent ? 'true' : undefined}
              scroll={false}
              replace
            >
              {option.label}
              <span className="filter-count">{count(option.count)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <SelectedInView selected={options.find((option) => option.isCurrent)?.label ?? ''} />
    </div>
  );
}

// One page type on one device. The device comes from the address (Mobile unless it says Desktop);
// the Product filter narrows that device's public sample.
export default async function FlavorPage({ params, searchParams }: Props) {
  const { id } = await params;
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  const search = await searchParams;
  const device = readDevice(search);
  const other = otherDevice(device);
  const filters = readFlavorFilters(search);
  const { total, results: sample } = flavorSample(id, device);
  const otherTotal = flavorSample(id, other).total;
  const shown = applyFlavorFilters(sample, filters);
  const isFiltered = filters.product !== undefined;
  const hrefFor = (next: FlavorFilters) => flavorHref(id, device, next);

  // Options come from this device's public sample.
  const productIds = [...new Set(sample.map((screen) => screen.product))];
  const productOptions: Option[] = [
    { label: 'All products', count: sample.length, filters: {}, isCurrent: !filters.product },
    ...productIds.map((productId) => ({
      label: query.getProduct({ access: ACCESS, id: productId }).name,
      count: applyFlavorFilters(sample, { product: productId }).length,
      filters: { product: productId },
      isCurrent: filters.product === productId,
    })),
  ];

  return (
    <div className="wrap page">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href={flavorsHref(device)}>Page types</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{flavorTitle(flavor)}</span>
      </nav>
      <header className="page-head">
        <h1>{flavorTitle(flavor)}</h1>
        <p className="page-lead data">
          {total === 0
            ? `No ${viewportLabel[device]} Screens`
            : `${deviceScreensLabel(total, device)}${total > sample.length ? ` · ${count(sample.length)} public` : ''}${fromPagesLabel(pageCount(sample))}`}
        </p>
      </header>

      {total === 0 ? (
        <div className="empty">
          <p>{flavorTitle(flavor)} has no {viewportLabel[device]} Screens yet{otherTotal > 0 ? `; it has ${deviceScreensLabel(otherTotal, other)}` : ''}.</p>
          {otherTotal > 0 ? <Link href={flavorHref(id, other)} className="button button-quiet">Show {viewportLabel[other]} Screens</Link> : null}
        </div>
      ) : (
        <>
          {productIds.length > 1 ? (
            <section className="filters" aria-label="Filter Screens">
              <FilterGroup label="Product" options={productOptions} href={hrefFor} />
            </section>
          ) : null}

          {isCaptureProblem(id) ? (
            <p className="capture-note">These captures got a block page or an empty page instead of the product’s own design.</p>
          ) : null}

          {/* Says how many match once a filter is on; the heading already gives the total. */}
          <div className={`results-bar${isFiltered ? '' : ' is-quiet'}`}>
            <p aria-live="polite" className="data">
              {isFiltered ? `${count(shown.length)} of ${deviceScreensLabel(sample.length, device)}` : ''}
            </p>
            {isFiltered ? <Link href={hrefFor({})} className="text-link" scroll={false} replace>Clear filter</Link> : null}
          </div>

          {shown.length === 0 ? (
            <div className="empty">
              <p>No {viewportLabel[device]} Screens from this product.</p>
              <Link href={hrefFor({})} className="button button-quiet" scroll={false} replace>Clear filter</Link>
            </div>
          ) : (
            <ScreenGrid screens={shown} context={{ kind: 'flavor', flavorId: id, device, filters }} />
          )}

          {total > sample.length ? (
            <PublicLimit
              title={`Public sample: ${count(sample.length)} of ${deviceScreensLabel(total, device)}`}
              detail="The rest is for members. Membership is not open yet."
            />
          ) : null}
        </>
      )}
    </div>
  );
}
