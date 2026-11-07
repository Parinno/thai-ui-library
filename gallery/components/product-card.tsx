import Link from 'next/link';
import type { ProductSummary } from '@/lib/product-previews';
import { productHref } from '@/lib/links';
import { flavorPreviewFrame } from '@/lib/tile-frames';
import { categoryName, screensLabel } from '@/lib/words';
import ScreenImage from './screen-image';

// A Product: one of its Screens, its name and domain, its category and how many Screens it has.
export default function ProductCard({ product, priority = false }: { product: ProductSummary; priority?: boolean }) {
  const category = categoryName(product.category);
  return (
    <Link href={productHref(product.productKind, product.id, product.device)} className={`flavor-card product-card flavor-card-${product.device}`}>
      <span className="well" style={{ aspectRatio: flavorPreviewFrame[product.device].aspectRatio }}>
        {product.preview ? (
          <ScreenImage
            src={product.preview.src}
            alt=""
            width={product.preview.width}
            height={product.preview.height}
            style={{ objectPosition: product.preview.position }}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
          />
        ) : null}
      </span>
      <span className="card-text">
        <span className="card-title">{product.name}</span>
        {product.name !== product.domain ? <span className="card-subtitle">{product.domain}</span> : null}
        <span className="card-data data">{category ? `${category} · ` : ''}{screensLabel(product.screenCount)}</span>
      </span>
    </Link>
  );
}
