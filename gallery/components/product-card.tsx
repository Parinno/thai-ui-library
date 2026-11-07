import Link from 'next/link';
import type { ProductSummary } from '@/lib/product-previews';
import { productHref } from '@/lib/links';
import { flavorPreviewFrame } from '@/lib/tile-frames';
import { categoryName, pagesLabel } from '@/lib/words';
import ProductIcon from './product-icon';
import ScreenImage from './screen-image';

// A Product: one of its Screens, its name and domain, its category and how many pages it has.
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
            sizes="(min-width: 56.25rem) 20vw, 50vw"
          />
        ) : null}
      </span>
      <span className="card-text">
        <span className="card-title product-card-title">
          <ProductIcon name={product.name} iconUrl={product.iconUrl} iconWidth={product.iconWidth} iconHeight={product.iconHeight} size="small" />
          <span title={product.name}>{product.name}</span>
        </span>
        {product.name !== product.domain ? <span className="card-subtitle">{product.domain}</span> : null}
        <span className="card-data data">{category ? `${category} · ` : ''}{pagesLabel(product.pageCount)}</span>
      </span>
    </Link>
  );
}
