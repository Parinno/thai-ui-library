import { Suspense } from 'react';
import Link from 'next/link';
import DeviceSwitch from './device-switch';
import NavLink, { ModeLink } from './nav-link';
import SiteSearch from './site-search';

// Wordmark, a page-type search, the width switch (Website only) and About. The Product Kinds are in the
// rail beside the page. The links read the width from the address; until it is read (or on a page built
// ahead, like the 404) they fall back to plain links.
export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="wrap site-header-row">
        <Suspense fallback={<StaticHeader />}>
          <ModeLink href="/" className="brand">Thai UI Library</ModeLink>
          <nav aria-label="Main" className="site-nav">
            <NavLink href="/about" className="site-nav-secondary">About</NavLink>
          </nav>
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
      <nav aria-label="Main" className="site-nav">
        <Link href="/about" className="site-nav-secondary">About</Link>
      </nav>
    </>
  );
}
