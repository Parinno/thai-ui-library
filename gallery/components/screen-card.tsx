import Link from 'next/link';
import type { ScreenResult } from '../../src/library-query.mjs';
import { query, ACCESS } from '@/lib/library';
import { tileFrame } from '@/lib/tile-frames';
import { flavorTitle, viewportLabel } from '@/lib/words';
import ScreenImage from './screen-image';

export default function ScreenCard({ screen, href, priority = false }: { screen: ScreenResult; href: string; priority?: boolean }) {
  const flavor = query.getFlavor({ access: ACCESS, id: screen.flavor });
  const product = query.getProduct({ access: ACCESS, id: screen.product });
  const size = query.getScreenSize({ access: ACCESS, id: screen.id });
  const frame = tileFrame[screen.viewport];
  const isCropped = size.height / size.width > frame.heightPerWidth;
  return (
    <Link href={href} className="screen-card">
      <span className={`screen-card-frame${isCropped ? ' is-cropped' : ''}`} style={{ aspectRatio: frame.aspectRatio }}>
        {/* The caption names the screen, so the image adds nothing for a screen reader. */}
        <ScreenImage
          src={screen.imageUrl}
          alt=""
          width={size.width}
          height={size.height}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
        />
      </span>
      <span className="screen-card-caption">
        <span className="screen-card-flavor">{flavorTitle(flavor)}</span>
        {flavor.nameTh ? <span className="screen-card-alt" lang="en">{flavor.name}</span> : null}
        <span className="screen-card-meta">
          {product.name} · {viewportLabel[screen.viewport]}
        </span>
      </span>
    </Link>
  );
}
