import type { Metadata } from 'next';
import Link from 'next/link';
import ScreenGrid from '@/components/screen-grid';
import PublicLimit from '@/components/public-limit';
import { productTeaser } from '@/lib/browse-context';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { categoryName, count, screensLabel } from '@/lib/words';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const product = orNotFound(() => query.getProduct({ access: ACCESS, id }));
  return {
    title: `${product.name} — UI Screens`,
    description: `Sample Screens from ${product.name} (${product.domain}) in the Thai UI reference library`,
  };
}

export default async function ProductPage({ params }: Props) {
  const { id } = await params;
  const product = orNotFound(() => query.getProduct({ access: ACCESS, id }));
  const { total, results } = productTeaser(id);
  const category = categoryName(product.category);

  return (
    <div className="wrap page">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href="/flavors">Page types</Link>
      </nav>
      <header className="page-head">
        <h1>{product.name}</h1>
        {product.name !== product.domain ? <p className="page-alt">{product.domain}</p> : null}
        <p className="page-lead data">
          {category ? `${category} · ` : ''}{screensLabel(total)} in the library
        </p>
      </header>

      <ScreenGrid screens={results} context={{ kind: 'product', productId: id }} />

      {total > results.length ? (
        <PublicLimit
          title={`Public sample: ${count(results.length)} of ${screensLabel(total)}`}
          detail="The rest is for members. Membership is not open yet."
        />
      ) : null}
    </div>
  );
}
