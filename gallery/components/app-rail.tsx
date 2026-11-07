'use client';

import Link from 'next/link';
import { readDevice, withDevice } from '@/lib/device-mode';
import { KINDS, kindLabel } from '@/lib/product-kinds';
import { useSearchParams } from 'next/navigation';
import { KindIcon } from './icons';
import { useCurrentKind } from './kind-nav';

// The global rail: one icon and label per Product Kind, down the left edge on wide screens and as a bar
// along the bottom on phones. Website keeps the width the visitor chose.
export default function AppRail() {
  const params = useSearchParams();
  const current = useCurrentKind();
  return (
    <nav aria-label="Product kinds" className="app-rail">
      {KINDS.map((kind) => (
        <Link key={kind} href={kind === 'website' ? withDevice('/website', readDevice(params)) : `/${kind}`} aria-current={kind === current ? 'page' : undefined}>
          <KindIcon kind={kind} />
          <span>{kindLabel[kind]}</span>
        </Link>
      ))}
    </nav>
  );
}

// The same links with no address to read (while the page streams in, or on a page built ahead).
export function StaticAppRail() {
  return (
    <nav aria-label="Product kinds" className="app-rail">
      {KINDS.map((kind) => (
        <Link key={kind} href={`/${kind}`}>
          <KindIcon kind={kind} />
          <span>{kindLabel[kind]}</span>
        </Link>
      ))}
    </nav>
  );
}
