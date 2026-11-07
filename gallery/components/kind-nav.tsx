'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { readDevice, withDevice } from '@/lib/device-mode';
import { isKind, KINDS, kindLabel, type Kind } from '@/lib/product-kinds';

// The Product Kind the visitor is in: the first part of the address, or on a Screen page the Kind it
// names (a Screen with no Kind named is a Website Screen). Undefined on pages outside any Kind, like About.
export function useCurrentKind(): Kind | undefined {
  const pathname = usePathname();
  const params = useSearchParams();
  const [, first] = pathname.split('/');
  if (isKind(first)) return first;
  if (first === 'screens') {
    const named = params.get('kind');
    return isKind(named) ? named : 'website';
  }
  return undefined;
}

// The header's way in: one link per Product Kind, then whatever else the header lists (About).
// Website keeps the width the visitor chose.
export default function KindNav({ children }: { children?: React.ReactNode }) {
  const params = useSearchParams();
  const current = useCurrentKind();
  return (
    <nav aria-label="Main" className="site-nav">
      {KINDS.map((kind) => (
        <Link key={kind} href={kind === 'website' ? withDevice('/website', readDevice(params)) : `/${kind}`} aria-current={kind === current ? 'page' : undefined}>
          {kindLabel[kind]}
        </Link>
      ))}
      {children}
    </nav>
  );
}

// The same links with no address to read (while the page streams in, or on a page built ahead).
export function StaticKindNav({ children }: { children?: React.ReactNode }) {
  return (
    <nav aria-label="Main" className="site-nav">
      {KINDS.map((kind) => <Link key={kind} href={`/${kind}`}>{kindLabel[kind]}</Link>)}
      {children}
    </nav>
  );
}

const sections = [
  { path: '', label: 'Products' },
  { path: '/page-types', label: 'Page types' },
  { path: '/flows', label: 'Flows' },
];

// Inside a Kind: its Products, and its page types and Flows across Products. Shown on those three lists
// only, not on a Product's own page, which has its own tabs.
export function KindSections({ kind }: { kind: Kind }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [, , section] = pathname.split('/');
  if (section !== undefined && section !== 'page-types' && section !== 'flows') return null;
  const device = readDevice(params);
  return (
    <nav aria-label={`${kindLabel[kind]} sections`} className="kind-sections">
      <div className="wrap">
        <ul>
          {sections.map(({ path, label }) => {
            const href = `/${kind}${path}`;
            const isCurrent = path === '' ? section === undefined : section === path.slice(1);
            return (
              <li key={label}>
                <Link href={kind === 'website' ? withDevice(href, device) : href} aria-current={isCurrent ? 'page' : undefined}>{label}</Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
