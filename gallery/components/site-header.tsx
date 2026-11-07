import Link from 'next/link';
import NavLink from './nav-link';
import SiteSearch from './site-search';

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="wrap site-header-row">
        <Link href="/" className="brand">
          Thai UI Library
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
