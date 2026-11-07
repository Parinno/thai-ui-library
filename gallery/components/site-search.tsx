'use client';

import { usePathname } from 'next/navigation';

// A page-type search on every page but /flavors, which has its own live search field.
// A plain GET form: it works without JavaScript and lands on /flavors?q=….
export default function SiteSearch() {
  const pathname = usePathname();
  if (pathname === '/flavors') return null;
  return (
    <form role="search" action="/flavors" className="site-search">
      <input type="search" name="q" aria-label="Find a page type" placeholder="Find a page type" autoComplete="off" />
    </form>
  );
}
