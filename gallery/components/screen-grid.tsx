import type { CSSProperties } from 'react';
import type { ScreenResult } from '../../src/library-query.mjs';
import { ACCESS, query } from '@/lib/library';
import { cardAnchor, screenHref, type BrowseContext } from '@/lib/browse-context';
import { isFeaturable } from '@/lib/capture-flags';
import { groupByPage } from '@/lib/page-groups';
import { flavorPreviews } from '@/lib/representative-crops';
import { flavorTitle, viewportLabel } from '@/lib/words';
import ScreenCard, { type CardText } from './screen-card';

// What a card says depends on what its list already says:
// a page type's list → product, then the source page's title;
// a product's list → page type, then the source page's title;
// the home sample → product, then page type.
function cardText(screen: ScreenResult, context: BrowseContext): CardText {
  const product = query.getProduct({ access: ACCESS, id: screen.product }).name;
  const flavor = flavorTitle(query.getFlavor({ access: ACCESS, id: screen.flavor }));
  const pageTitle = query.getScreenSource({ access: ACCESS, id: screen.id }).pageTitle;
  if (context.kind === 'flavor') return { title: product, subtitle: pageTitle, subtitleIsSource: true };
  if (context.kind === 'product') return { title: flavor, subtitle: pageTitle, subtitleIsSource: true };
  return { title: product, subtitle: flavor, subtitleIsSource: false };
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
// `asRail` lays the grid out as one swipeable row on phones (the home page's rail).
export default function ScreenGrid({ screens, context, priorityCount = 4, asRail = false }: {
  screens: ScreenResult[]; context: BrowseContext; priorityCount?: number; asRail?: boolean;
}) {
  const { device } = context;
  const pages = groupByPage(screens).flatMap((group) => group.pages);
  // Most page types hold only a few pages per device. Wide screens then size the cards to the images
  // instead of leaving them in narrow columns.
  const isFew = pages.length <= (device === 'desktop' ? 2 : 4);
  return (
    <ul
      className={`screen-grid screen-grid-${device}${asRail ? ' is-rail' : ''}${isFew ? ' is-few' : ''}`}
      style={{ '--cards': pages.length } as CSSProperties}
      aria-label={`${viewportLabel[device]} pages`}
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
