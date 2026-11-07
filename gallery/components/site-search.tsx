'use client';

import { usePathname } from 'next/navigation';
import { useCurrentKind } from './kind-nav';

// A page-type search on every page but a Kind's page types, which has its own live search field.
// A plain GET form: it works without JavaScript and lands on the Kind's page types with ?q=….
// Outside any Kind (About, Request removal) it searches Website.
export default function SiteSearch() {
  const pathname = usePathname();
  const kind = useCurrentKind() ?? 'website';
  if (pathname === `/${kind}/page-types`) return null;
  return (
    <form role="search" action={`/${kind}/page-types`} className="site-search">
      <input type="search" name="q" aria-label="Find a page type" placeholder="Search" autoComplete="off" />
    </form>
  );
}
