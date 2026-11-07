import type { SectionResult } from '../../src/library-query.mjs';
import ScreenShot from './screen-shot';
import { screenHref, type BrowseContext } from '@/lib/browse-context';

// The right pane of a Product page: the selected item's title and Screen count, then its Screens in one
// row that scrolls sideways inside the pane.
export default function Pane({ title, countLabel, screens, context, labelFor, note }: {
  title: string; countLabel: string; screens: SectionResult[]; context: BrowseContext; labelFor: (screen: SectionResult, index: number) => string; note?: React.ReactNode;
}) {
  return (
    <>
      <header className="pane-head">
        <h2>{title}</h2>
        <p className="data">{countLabel}</p>
      </header>
      {note}
      <ul className="pane-row" aria-label={`${title}, Sections`}>
        {screens.map((screen, index) => (
          <ScreenShot key={screen.id} screen={screen} href={screenHref(screen.id, context)} label={labelFor(screen, index)} priority={index < 4} />
        ))}
      </ul>
    </>
  );
}
