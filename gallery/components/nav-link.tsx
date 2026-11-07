'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { readDevice, withDevice } from '@/lib/device-mode';

// A link inside the gallery that keeps the device the visitor is browsing.
export function ModeLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const params = useSearchParams();
  return <Link href={withDevice(href, readDevice(params))} className={className}>{children}</Link>;
}

export default function NavLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const isCurrent = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link href={withDevice(href, readDevice(params))} className={className} aria-current={isCurrent ? 'page' : undefined}>
      {children}
    </Link>
  );
}
