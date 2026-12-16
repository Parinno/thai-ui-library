'use client';

import { usePathname } from 'next/navigation';
import { useCurrentKind } from './kind-nav';

// A pattern search on every page but a Kind's patterns, which has its own live search field.
// A plain GET form: it works without JavaScript and lands on the Kind's patterns with ?q=….
// Outside any Kind (About, Request removal) it searches Website.
export default function SiteSearch() {
  const pathname = usePathname();
  const kind = useCurrentKind() ?? 'website';
  if (pathname === `/${kind}/patterns`) return null;
  return (
    <form role="search" action={`/${kind}/patterns`} className="site-search">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
      </svg>
      <input type="search" name="q" aria-label="Find a pattern" placeholder="Search patterns" autoComplete="off" />
    </form>
  );
}
