import Link from 'next/link';
import { ViewTransition } from 'react';
import type { ScreenResult } from '../../src/library-query.mjs';
import { query, ACCESS } from '@/lib/library';
import { cropPosition } from '@/lib/representative-crops';
import { tileFrame } from '@/lib/tile-frames';
import { screenImageName } from '@/lib/view-names';
import ScreenImage from './screen-image';

// One captured page in a list: its first section's image in the device's frame, then three lines.
// The title and subtitle are whatever the list around the card does not already say; the data line
// counts the page's sections. A source page title is the site's own (`source-text`), in its language.
export type CardText = { title: string; subtitle: string | null; subtitleIsSource: boolean };

export default function ScreenCard({ screen, href, text, sectionCount, priority = false }: {
  screen: ScreenResult; href: string; text: CardText; sectionCount: number; priority?: boolean;
}) {
  const size = query.getScreenSize({ access: ACCESS, id: screen.id });
  const source = query.getScreenSource({ access: ACCESS, id: screen.id });
  const frame = tileFrame[screen.viewport];
  // Always the same form: how many of the page's sections this list holds.
  const data = source.sectionCount === 1 ? '1 section' : `${sectionCount} of ${source.sectionCount} sections`;
  return (
    <Link href={href} className="screen-card">
      <ViewTransition name={screenImageName(screen.id)} share="screen-morph" update="card-move" enter="card-enter" exit="card-exit" default="none">
        <span className="well" style={{ aspectRatio: frame.aspectRatio }}>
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
      </ViewTransition>
      <span className="card-text">
        <span className="card-title">{text.title}</span>
        {text.subtitle ? <span className={`card-subtitle${text.subtitleIsSource ? ' source-text' : ''}`}>{text.subtitle}</span> : null}
        <span className="card-data data">{data}</span>
      </span>
    </Link>
  );
}
