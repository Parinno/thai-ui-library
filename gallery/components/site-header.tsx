import { Suspense } from 'react';
import Link from 'next/link';
import NavLink from './nav-link';
import SiteSearch from './site-search';

// Wordmark, a page-type search and About. The Product Kinds are in the rail beside the page. Until the
// address is read (or on a page built ahead, like the 404) the links fall back to plain links.
export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="frame site-header-row">
        <Suspense fallback={<StaticHeader />}>
          <Link href="/" className="brand">Thai UI Library</Link>
          <nav aria-label="Main" className="site-nav">
            <NavLink href="/about" className="site-nav-secondary">About</NavLink>
          </nav>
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
