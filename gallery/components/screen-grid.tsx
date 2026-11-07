import type { CSSProperties } from 'react';
import type { ScreenResult } from '../../src/library-query.mjs';
import { ACCESS, query } from '@/lib/library';
import { cardAnchor, screenHref, type BrowseContext } from '@/lib/browse-context';
import { isFeaturable } from '@/lib/capture-flags';
import { groupByPage } from '@/lib/page-groups';
import { flavorPreviews } from '@/lib/representative-crops';
import { widthWord } from '@/lib/words';
import ScreenCard, { type CardText } from './screen-card';

// What a card says depends on what its list already says:
// a page type's list → product, then the source page's title;
// a product's list, grouped by page type → the page's path, then the source page's title.
function cardText(screen: ScreenResult, context: BrowseContext): CardText {
  const source = query.getScreenSource({ access: ACCESS, id: screen.id });
  if (context.kind === 'product') return { title: source.pagePath, subtitle: source.pageTitle, subtitleIsSource: true };
  const product = query.getProduct({ access: ACCESS, id: screen.product }).name;
  return { title: product, subtitle: source.pageTitle, subtitleIsSource: true };
}

// The section that shows a page best: the one hand-picked for its page type, else the first not
// covered by blur or a popup, else the first.
function coverOf(screens: ScreenResult[]) {
  return screens.find((screen) => flavorPreviews[screen.flavor]?.screen === screen.id)
    ?? screens.find((screen) => isFeaturable(screen.id))
    ?? screens[0];
}

// One device's pages in one grid, in that device's frame, one card per captured page.
// Each card carries the list it sits in, so the Screen page can step through it and link back here.
export default function ScreenGrid({ screens, context, priorityCount = 4 }: {
  screens: ScreenResult[]; context: BrowseContext; priorityCount?: number;
}) {
  const { device } = context;
  const pages = groupByPage(screens).flatMap((group) => group.pages);
  // Most page types hold only a few pages per device. Large windows then size the cards to the images
  // instead of leaving them in narrow columns.
  const isFew = pages.length <= (device === 'desktop' ? 2 : 4);
  return (
    <ul
      className={`screen-grid screen-grid-${device}${isFew ? ' is-few' : ''}`}
      style={{ '--cards': pages.length } as CSSProperties}
      aria-label={`${widthWord(context.productKind, device)}pages`}
    >
      {pages.map((page, index) => {
        const [first] = page.screens;
        const cover = coverOf(page.screens);
        // Anchored at the page's first section, which is where Back returns to.
        return (
          <li key={page.key} id={cardAnchor(first.id)}>
            <ScreenCard screen={cover} href={screenHref(cover.id, context)} text={cardText(cover, context)} sectionCount={page.screens.length} priority={index < priorityCount} />
          </li>
        );
      })}
    </ul>
  );
}
