import Link from 'next/link';
import { Fragment, ViewTransition } from 'react';
import type { SectionResult } from '../../src/library-query.mjs';
import { query, ACCESS, listImageUrlFor } from '@/lib/library';
import { cropPosition } from '@/lib/representative-crops';
import { tileFrame } from '@/lib/tile-frames';
import { screenImageName } from '@/lib/view-names';
import ScreenImage from './screen-image';

// One captured page in a list: three lines above its first section's image in the device's frame.
// The title and subtitle are whatever the list around the card does not already say; the data line
// counts the page's sections and says when the list shows only some of them. A source page title is the site's own (`source-text`), in its language.
export type CardText = { title: string; subtitle: string | null; subtitleIsSource: boolean };

export default function ScreenCard({ screen, href, text, sectionCount, priority = false }: {
  screen: SectionResult; href: string; text: CardText; sectionCount: number; priority?: boolean;
}) {
  const size = query.getSectionSize({ access: ACCESS, id: screen.id });
  const source = query.getSectionSource({ access: ACCESS, id: screen.id });
  const frame = tileFrame[screen.viewport];
  // How many of the page's sections this list holds: all of them, or how many are shown.
  const data = sectionCount === source.sectionCount
    ? `${source.sectionCount} ${source.sectionCount === 1 ? 'section' : 'sections'}`
    : `${sectionCount} of ${source.sectionCount} sections shown`;
  return (
    <Link href={href} className="screen-card">
      <span className="card-text">
        <span className="card-title"><span className="card-copy">{breakAtDots(text.title)}</span></span>
        {text.subtitle ? <span className={`card-subtitle${text.subtitleIsSource ? ' source-text' : ''}`}><span className="card-copy">{text.subtitle}</span></span> : null}
        <span className="card-data data"><span className="card-copy">{data}</span></span>
      </span>
      <ViewTransition name={screenImageName(screen.id)} share="screen-morph" update="card-move" enter="card-enter" exit="card-exit" default="none">
        <span className="well" style={{ aspectRatio: frame.aspectRatio }}>
          {/* The caption names the screen, so the image adds nothing for a screen reader. */}
          <ScreenImage
            src={listImageUrlFor(screen)}
            alt=""
            width={size.width}
            height={size.height}
            style={{ objectPosition: cropPosition(screen.id, size, frame.heightPerWidth) }}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            sizes="(min-width: 56.25rem) 20vw, 50vw"
          />
        </span>
      </ViewTransition>
    </Link>
  );
}

// A domain such as krungsriasset.com may break before its dots on a narrow card, not mid-word.
function breakAtDots(title: string) {
  const parts = title.split('.');
  return parts.map((part, index) => (index === 0 ? part : <Fragment key={index}><wbr />.{part}</Fragment>));
}
