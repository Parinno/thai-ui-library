import type { ScreenResult } from '../../src/library-query.mjs';
import ScreenCard from './screen-card';

export default function ScreenGrid({ screens }: { screens: ScreenResult[] }) {
  return (
    <ul className="screen-grid">
      {screens.map((screen, index) => (
        <li key={screen.id}>
          <ScreenCard screen={screen} priority={index < 4} />
        </li>
      ))}
    </ul>
  );
}
