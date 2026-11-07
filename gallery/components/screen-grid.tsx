import type { ScreenResult } from '../../src/library-query.mjs';
import { cardAnchor, screenHref, type BrowseContext } from '@/lib/browse-context';
import ScreenCard from './screen-card';

// Each card carries the list it sits in, so the Screen page can step through it and link back here.
export default function ScreenGrid({ screens, context }: { screens: ScreenResult[]; context: BrowseContext }) {
  return (
    <ul className="screen-grid">
      {screens.map((screen, index) => (
        <li key={screen.id} id={cardAnchor(screen.id)}>
          <ScreenCard screen={screen} href={screenHref(screen.id, context)} priority={index < 4} />
        </li>
      ))}
    </ul>
  );
}
