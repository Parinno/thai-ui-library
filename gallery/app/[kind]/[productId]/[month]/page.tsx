import type { Metadata } from 'next';
import Link from 'next/link';
import ProductShell from '@/components/product-shell';
import ScreenGrid from '@/components/screen-grid';
import PublicLimit from '@/components/public-limit';
import { productSample } from '@/lib/browse-context';
import { otherDevice, readDevice } from '@/lib/device-mode';
import { ACCESS, query } from '@/lib/library';
import { productHref } from '@/lib/links';
import { pageCount } from '@/lib/page-groups';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { readProductRoute } from '@/lib/product-route';
import { count, flavorTitle, fromPagesLabel, kindScreensLabel, monthName, widthWord } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string; productId: string; month: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind, product, month } = readProductRoute(await params);
  return {
    title: `${product.name}, ${monthName(month)} — ${kindLabel[kind]} Screens`,
    description: `Sample Screens from ${product.name} (${product.domain}), ${kindLabel[kind]}, captured by ${monthName(month)}, in the Thai UI reference library`,
    alternates: { canonical: `/${kind}/${encodeURIComponent(product.id)}/${month}` },
  };
}

// One Product's Screens for one capture month, grouped by page type.
export default async function ProductPage({ params, searchParams }: Props) {
  const { kind, product, months, month } = readProductRoute(await params);
  const device = kindDevice(kind, readDevice(await searchParams));
  const other = otherDevice(device);
  const { total, results } = productSample(kind, product.id, month, device);
  const otherTotal = kind === 'website' ? productSample(kind, product.id, month, other).total : 0;

  // Page types with the most Screens first.
  const groups = [...Map.groupBy(results, (screen) => screen.flavor)]
    .map(([flavorId, screens]) => ({ flavor: query.getFlavor({ access: ACCESS, id: flavorId }), screens }))
    .sort((a, b) => b.screens.length - a.screens.length);

  const lead = total === 0
    ? `No ${widthWord(kind, device)}Screens`
    : `${kindScreensLabel(kind, total, device)}${total > results.length ? ` · ${count(results.length)} public` : ''}${fromPagesLabel(pageCount(results))}`;

  return (
    <ProductShell kind={kind} product={product} month={month} months={months} device={device} tab="page-types" lead={lead}>
      {total === 0 ? (
        <div className="empty">
          <p>{product.name} has no {widthWord(kind, device)}Screens in {monthName(month)}{otherTotal > 0 ? `; it has ${kindScreensLabel(kind, otherTotal, other)}` : ''}.</p>
          {otherTotal > 0 ? <Link href={productHref(kind, product.id, other, month)} className="button button-quiet">Show {widthWord(kind, other)}Screens</Link> : null}
        </div>
      ) : (
        groups.map(({ flavor, screens }) => (
          <section key={flavor.id} className="page-type-group" aria-labelledby={`flavor-${flavor.id}`}>
            <div className="section-head">
              <h2 id={`flavor-${flavor.id}`}>{flavorTitle(flavor)}</h2>
              <span className="data">{kindScreensLabel(kind, screens.length, device)}</span>
            </div>
            <ScreenGrid screens={screens} context={{ kind: 'product', productKind: kind, productId: product.id, month, device }} />
          </section>
        ))
      )}

      {total > results.length ? (
        <PublicLimit
          title={`Public sample: ${count(results.length)} of ${kindScreensLabel(kind, total, device)}`}
          detail="The rest is for members. Membership is not open yet."
        />
      ) : null}
    </ProductShell>
  );
}
