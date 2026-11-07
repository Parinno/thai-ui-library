'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { DEVICES, readDevice, setDevice, type Device } from '@/lib/device-mode';
import { viewportLabel } from '@/lib/words';
import { useCurrentKind } from './kind-nav';

// The width of Website Screens, one at a time: two links that keep the visitor on the same page and only change
// the device. On a Screen the device is the Screen's own, so the link names it outright and the
// Screen page moves to the same page captured on the other device (or that device's list).
export default function DeviceSwitch() {
  const pathname = usePathname();
  const params = useSearchParams();
  const kind = useCurrentKind();
  const current = readDevice(params);
  const isScreen = pathname.startsWith('/screens/');

  // Only what the switch needs travels: the page-type search text, and on a Screen which kind of list
  // it was opened from. A Product filter is dropped, since the other device has its own products.
  function hrefFor(device: Device) {
    const next = new URLSearchParams();
    const text = params.get('q');
    if (text) next.set('q', text);
    if (isScreen) {
      const origin = params.get('in');
      const month = params.get('month');
      if (origin === 'product') next.set('in', origin);
      if (origin === 'product' && month) next.set('month', month);
      next.set('device', device);
    } else {
      setDevice(next, device);
    }
    const search = next.toString();
    return `${pathname}${search ? `?${search}` : ''}`;
  }

  // Width is a Website choice, and a Flow keeps the width it was captured at.
  if (kind !== 'website' || pathname.split('/').includes('flows') || params.get('in') === 'flow') return null;
  return <DeviceLinks current={current} hrefs={{ mobile: hrefFor('mobile'), desktop: hrefFor('desktop') }} />;
}

// The same two links with no address to read (while the page streams in, or with no JavaScript yet).
export function DeviceLinks({ current, hrefs }: { current?: Device; hrefs: Record<Device, string> }) {
  return (
    <nav className="device-switch" aria-label="Screen width">
      {DEVICES.map((device) => (
        <Link key={device} href={hrefs[device]} aria-current={device === current ? 'true' : undefined} prefetch={false}>
          {viewportLabel[device]}
        </Link>
      ))}
    </nav>
  );
}
