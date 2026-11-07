'use client';

import Link from 'next/link';
import { KINDS, kindLabel } from '@/lib/product-kinds';
import { KindIcon } from './icons';
import { useCurrentKind } from './kind-nav';

// The global rail: one icon and label per Product Kind, down the left edge on wide screens and as a bar
// along the bottom on phones.
export default function AppRail() {
  const current = useCurrentKind();
  return (
    <nav aria-label="Product kinds" className="app-rail">
      <div className="app-rail-links">
        {KINDS.map((kind) => (
          <Link key={kind} href={`/${kind}`} aria-current={kind === current ? 'page' : undefined}>
            <KindIcon kind={kind} />
            <span>{kindLabel[kind]}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}

// The same links with no address to read (while the page streams in, or on a page built ahead).
export function StaticAppRail() {
  return (
    <nav aria-label="Product kinds" className="app-rail">
      <div className="app-rail-links">
        {KINDS.map((kind) => (
          <Link key={kind} href={`/${kind}`}>
            <KindIcon kind={kind} />
            <span>{kindLabel[kind]}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
