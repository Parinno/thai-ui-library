import { Suspense } from 'react';
import Link from 'next/link';
import DeviceSwitch from './device-switch';
import KindNav, { StaticKindNav } from './kind-nav';
import NavLink, { ModeLink } from './nav-link';
import SiteSearch from './site-search';

// Wordmark, the three Product Kinds, About, the width switch (Website only) and a page-type search. The links read the device from
// the address; until it is read (or on a page built ahead, like the 404) they fall back to plain links.
export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="wrap site-header-row">
        <Suspense fallback={<StaticHeader />}>
          <ModeLink href="/" className="brand">Thai UI Library</ModeLink>
          <KindNav>
            <NavLink href="/about" className="site-nav-secondary">About</NavLink>
          </KindNav>
          <DeviceSwitch />
          <SiteSearch />
        </Suspense>
      </div>
    </header>
  );
}

function StaticHeader() {
  return (
    <>
      <Link href="/" className="brand">Thai UI Library</Link>
      <StaticKindNav>
        <Link href="/about" className="site-nav-secondary">About</Link>
      </StaticKindNav>
    </>
  );
}
