import Link from 'next/link';
import { ViewTransition } from 'react';
import type { SectionResult } from '../../src/library-query.mjs';
import { query, ACCESS, listImageUrlFor } from '@/lib/library';
import { cardAnchor } from '@/lib/browse-context';
import { cropPosition } from '@/lib/representative-crops';
import { paneFrame } from '@/lib/tile-frames';
import { screenImageName } from '@/lib/view-names';
import ScreenImage from './screen-image';

// One Screen in a pane's row: the image alone, in the width's frame, opening the Screen page.
// The label says which Screen it is, since the image carries no caption.
export default function ScreenShot({ screen, href, label, priority = false }: {
  screen: SectionResult; href: string; label: string; priority?: boolean;
}) {
  const size = query.getSectionSize({ access: ACCESS, id: screen.id });
  const frame = paneFrame[screen.viewport];
  return (
    <li id={cardAnchor(screen.id)} className={`pane-shot pane-shot-${screen.viewport}`}>
      <Link href={href} aria-label={label} className="screen-card">
        <ViewTransition name={screenImageName(screen.id)} share="screen-morph" update="card-move" enter="card-enter" exit="card-exit" default="none">
          <span className="well" style={{ aspectRatio: frame.aspectRatio }}>
            <ScreenImage
              src={listImageUrlFor(screen)}
              alt=""
              width={size.width}
              height={size.height}
              style={{ objectPosition: cropPosition(screen.id, size, frame.heightPerWidth) }}
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              sizes={screen.viewport === 'mobile' ? '256px' : '480px'}
            />
          </span>
        </ViewTransition>
      </Link>
    </li>
  );
}
