'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { readDevice, withDevice } from '@/lib/device-mode';
import { isKind, kindLabel, type Kind } from '@/lib/product-kinds';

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
