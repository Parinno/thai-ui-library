import Link from 'next/link';
import NavLink from './nav-link';
import SiteSearch from './site-search';

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="wrap site-header-row">
        <Link href="/" className="brand">
          <span>Thai UI Library</span>
          <span className="brand-mark" aria-hidden="true">TH</span>
        </Link>
        <nav aria-label="Main" className="site-nav">
          <NavLink href="/flavors">Page types</NavLink>
          <NavLink href="/about">About</NavLink>
        </nav>
        <SiteSearch />
      </div>
    </header>
  );
}
