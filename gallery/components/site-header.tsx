import { Suspense } from 'react';
import Link from 'next/link';
import NavLink from './nav-link';
import AppRail, { StaticAppRail } from './app-rail';
import SiteSearch from './site-search';

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="wrap site-header-row">
        <Link href="/" className="brand">Thai UI Library</Link>
        <Suspense fallback={<StaticAppRail />}><AppRail /></Suspense>
        <nav aria-label="Main" className="site-nav">
          <Suspense fallback={<Link href="/about">About</Link>}>
            <NavLink href="/about" className="site-nav-secondary">About</NavLink>
          </Suspense>
        </nav>
        <Suspense><SiteSearch /></Suspense>
      </div>
    </header>
  );
}
