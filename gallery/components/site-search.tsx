'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { readDevice, setDevice } from '@/lib/device-mode';
import { useCurrentKind } from './kind-nav';

// A page-type search on every page but a Kind's page types, which has its own live search field.
// A plain GET form: it works without JavaScript and lands on the Kind's page types with ?q=…, on the same device.
// Outside any Kind (About, Request removal) it searches Website.
export default function SiteSearch() {
  const pathname = usePathname();
  const params = useSearchParams();
  const kind = useCurrentKind() ?? 'website';
  if (pathname === `/${kind}/page-types`) return null;
  const device = kind === 'website' ? setDevice(new URLSearchParams(), readDevice(params)).get('device') : null;
  return (
    <form role="search" action={`/${kind}/page-types`} className="site-search">
      {device ? <input type="hidden" name="device" value={device} /> : null}
      <input type="search" name="q" aria-label="Find a page type" placeholder="Search" autoComplete="off" />
    </form>
  );
}
