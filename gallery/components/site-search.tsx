'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { readDevice, setDevice } from '@/lib/device-mode';

// A page-type search on every page but /flavors, which has its own live search field.
// A plain GET form: it works without JavaScript and lands on /flavors?q=…, on the same device.
export default function SiteSearch() {
  const pathname = usePathname();
  const params = useSearchParams();
  if (pathname === '/flavors') return null;
  const device = setDevice(new URLSearchParams(), readDevice(params)).get('device');
  return (
    <form role="search" action="/flavors" className="site-search">
      {device ? <input type="hidden" name="device" value={device} /> : null}
      <input type="search" name="q" aria-label="Find a page type" placeholder="Search" autoComplete="off" />
    </form>
  );
}
