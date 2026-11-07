import Link from 'next/link';
import type { ScreenResult } from '../../src/library-query.mjs';
import { query, ACCESS } from '@/lib/library';
import { cropPosition } from '@/lib/representative-crops';
import { tileFrame } from '@/lib/tile-frames';
import { flavorTitle, sectionLabel, viewportLabel } from '@/lib/words';
import ScreenImage from './screen-image';

// What the list around the card already says, so the caption leads with what tells cards apart.
// On a page type's list every card has the same type: lead with the product and the page it came from.
// The page title is the source site's own (`source-text`), so it stays in whatever language the site used.
export type CardLead = 'flavor' | 'product';

export default function ScreenCard({ screen, href, lead, showProduct = true, priority = false }: {
  screen: ScreenResult; href: string; lead: CardLead; showProduct?: boolean; priority?: boolean;
}) {
  const flavor = query.getFlavor({ access: ACCESS, id: screen.flavor });
  const product = query.getProduct({ access: ACCESS, id: screen.product });
  const size = query.getScreenSize({ access: ACCESS, id: screen.id });
  const source = query.getScreenSource({ access: ACCESS, id: screen.id });
  const frame = tileFrame[screen.viewport];
  const isCropped = size.height / size.width > frame.heightPerWidth;
  const meta = [
    lead === 'flavor' && showProduct ? product.name : null,
    viewportLabel[screen.viewport],
    sectionLabel(source),
  ].filter(Boolean).join(' · ');
  return (
    <Link href={href} className="screen-card">
      <span className={`screen-card-frame${isCropped ? ' is-cropped' : ''}`} style={{ aspectRatio: frame.aspectRatio }}>
        {/* The caption names the screen, so the image adds nothing for a screen reader. */}
        <ScreenImage
          src={screen.imageUrl}
          alt=""
          width={size.width}
          height={size.height}
          style={{ objectPosition: cropPosition(screen.id, size, frame.heightPerWidth) }}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
        />
      </span>
      <span className="screen-card-caption">
        {lead === 'product' ? (
          <>
            <span className="screen-card-title">{product.name}</span>
            {source.pageTitle ? <span className="screen-card-page source-text">{source.pageTitle}</span> : null}
          </>
        ) : (
          <>
            <span className="screen-card-title">{flavorTitle(flavor)}</span>
          </>
        )}
        <span className="screen-card-meta">{meta}</span>
      </span>
    </Link>
  );
}
