import type { Metadata } from 'next';
import Link from 'next/link';
import ScreenGrid from '@/components/screen-grid';
import PublicLimit from '@/components/public-limit';
import { flavorsHref, productHref, productTeaser } from '@/lib/browse-context';
import { otherDevice, readDevice } from '@/lib/device-mode';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { pageCount } from '@/lib/page-groups';
import { categoryName, count, deviceScreensLabel, fromPagesLabel, viewportLabel } from '@/lib/words';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const product = orNotFound(() => query.getProduct({ access: ACCESS, id }));
  return {
    title: `${product.name} — UI Screens`,
    description: `Sample Screens from ${product.name} (${product.domain}) in the Thai UI reference library`,
    alternates: { canonical: `/products/${encodeURIComponent(id)}` },
  };
}

// One product's Screens on one device.
export default async function ProductPage({ params, searchParams }: Props) {
  const { id } = await params;
  const product = orNotFound(() => query.getProduct({ access: ACCESS, id }));
  const device = readDevice(await searchParams);
  const other = otherDevice(device);
  const { total, results } = productTeaser(id, device);
  const otherTotal = productTeaser(id, other).total;
  const category = categoryName(product.category);

  return (
    <div className="wrap page">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href={flavorsHref(device)}>Page types</Link>
      </nav>
      <header className="page-head">
        <h1>{product.name}</h1>
        {product.name !== product.domain ? <p className="page-alt">{product.domain}</p> : null}
        <p className="page-lead data">
          {category ? `${category} · ` : ''}
          {total === 0 ? `No ${viewportLabel[device]} Screens` : deviceScreensLabel(total, device)}
          {total > results.length ? ` · ${count(results.length)} public` : ''}
          {total > 0 ? fromPagesLabel(pageCount(results)) : ''}
        </p>
      </header>

      {total === 0 ? (
        <div className="empty">
          <p>{product.name} has no {viewportLabel[device]} Screens yet{otherTotal > 0 ? `; it has ${deviceScreensLabel(otherTotal, other)}` : ''}.</p>
          {otherTotal > 0 ? <Link href={productHref(id, other)} className="button button-quiet">Show {viewportLabel[other]} Screens</Link> : null}
        </div>
      ) : (
        <ScreenGrid screens={results} context={{ kind: 'product', productId: id, device }} />
      )}

      {total > results.length ? (
        <PublicLimit
          title={`Public sample: ${count(results.length)} of ${deviceScreensLabel(total, device)}`}
          detail="The rest is for members. Membership is not open yet."
        />
      ) : null}
    </div>
  );
}
