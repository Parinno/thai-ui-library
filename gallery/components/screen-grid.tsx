import type { CSSProperties } from 'react';
import type { ScreenResult } from '../../src/library-query.mjs';
import { ACCESS, query } from '@/lib/library';
import { cardAnchor, screenHref, type BrowseContext } from '@/lib/browse-context';
import { isFeaturable } from '@/lib/capture-flags';
import { groupByPage } from '@/lib/page-groups';
import { flavorPreviews } from '@/lib/representative-crops';
import { count, flavorTitle, viewportLabel } from '@/lib/words';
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

// Desktop pages and mobile pages in separate grids, each with its own frame, one card per captured page.
// Each card carries the list it sits in, so the Screen page can step through it and link back here.
// `asRail` lays each grid out as one swipeable row on phones (the home page's rails).
export default function ScreenGrid({ screens, context, headingLevel = 2, priorityCount = 4, asRail = false }: {
  screens: ScreenResult[]; context: BrowseContext; headingLevel?: 2 | 3; priorityCount?: number; asRail?: boolean;
}) {
  const groups = groupByPage(screens);
  // Most page types hold only a page or two per device. Wide screens then size the cards to the
  // images instead of leaving them in narrow columns, and one desktop page sits beside up to two
  // mobile pages, so the two can be compared side by side.
  const pagesOf = (device: string) => groups.find((group) => group.device === device)?.pages.length ?? 0;
  const isPaired = groups.length === 2 && pagesOf('desktop') === 1 && pagesOf('mobile') <= 2;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  let shown = 0;
  return (
    <div className={`device-groups${isPaired ? ' is-paired' : ''}`}>
      {groups.map((group) => {
        const screenTotal = group.pages.reduce((sum, page) => sum + page.screens.length, 0);
        return (
          <section key={group.device} className="device-group" aria-label={groups.length > 1 ? undefined : viewportLabel[group.device]}>
            {groups.length > 1 ? (
              <div className="device-head">
                <Heading>{viewportLabel[group.device]}</Heading>
                <span className="data">{count(group.pages.length)} {group.pages.length === 1 ? 'page' : 'pages'} · {count(screenTotal)} {screenTotal === 1 ? 'Screen' : 'Screens'}</span>
              </div>
            ) : null}
            <ul
              className={`screen-grid screen-grid-${group.device}${asRail ? ' is-rail' : ''}${group.pages.length <= (group.device === 'desktop' ? 2 : 4) ? ' is-few' : ''}`}
              style={{ '--cards': group.pages.length } as CSSProperties}
            >
              {group.pages.map((page) => {
                const [first] = page.screens;
                const cover = coverOf(page.screens);
                const priority = shown++ < priorityCount;
                // Anchored at the page's first section, which is where Back returns to.
                return (
                  <li key={page.key} id={cardAnchor(first.id)}>
                    <ScreenCard screen={cover} href={screenHref(cover.id, context)} text={cardText(cover, context)} sectionCount={page.screens.length} priority={priority} />
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
