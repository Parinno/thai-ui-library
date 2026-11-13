import Link from 'next/link';
import { ViewTransition } from 'react';
import type { ScreenSections } from '../../src/library-query.mjs';
import { query, ACCESS, listImageUrlFor } from '@/lib/library';
import { cardAnchor, screenHref, type BrowseContext } from '@/lib/browse-context';
import { screenImageName } from '@/lib/view-names';
import ScreenImage from './screen-image';

// A whole captured page as one long image: its Sections stacked in the order they were cut, with no gap
// between them. Each Section opens its own page, where the viewer steps through the page's Sections.
export default function PageStrip({ screen, context }: { screen: ScreenSections; context: BrowseContext }) {
  const sizes = screen.viewport === 'mobile' ? '390px' : '(min-width: 56.25rem) 960px, 100vw';
  return (
    <ol className={`page-strip page-strip-${screen.viewport}`} aria-label={`${screen.pageTitle ?? screen.pagePath}, sections in order`}>
      {screen.sections.map((section, index) => {
        const size = query.getSectionSize({ access: ACCESS, id: section.id });
        return (
          <li key={section.id} id={cardAnchor(section.id)}>
            <Link href={screenHref(section.id, context)} aria-label={`Section ${index + 1} of ${screen.sectionCount}`}>
              <ViewTransition name={screenImageName(section.id)} share="screen-morph" default="none">
                <ScreenImage src={listImageUrlFor(section)} alt="" width={size.width} height={size.height} loading={index < 2 ? 'eager' : 'lazy'} decoding="async" sizes={sizes} />
              </ViewTransition>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
