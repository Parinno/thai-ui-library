import Link from 'next/link';
import type { ScreenResult } from '../../src/library-query.mjs';
import { query, ACCESS } from '@/lib/library';
import { flavorTitle, viewportLabel } from '@/lib/words';

type Screen = ScreenResult;

export default function ScreenCard({ screen, priority = false }: { screen: Screen; priority?: boolean }) {
  const flavor = query.getFlavor({ access: ACCESS, id: screen.flavor });
  const product = query.getProduct({ access: ACCESS, id: screen.product });
  return (
    <Link href={`/screens/${screen.id}`} className="screen-card">
      <span className={`screen-card-frame screen-card-frame-${screen.viewport}`}>
        <img
          src={screen.imageUrl}
          alt={`${flavorTitle(flavor)} ของ ${product.name} บน${viewportLabel[screen.viewport]}`}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
        />
      </span>
      <span className="screen-card-caption">
        <span className="screen-card-flavor">{flavorTitle(flavor)}</span>
        <span className="screen-card-meta">
          {product.name} · {viewportLabel[screen.viewport]}
        </span>
      </span>
    </Link>
  );
}
