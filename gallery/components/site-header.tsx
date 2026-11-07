import Link from 'next/link';
import NavLink from './nav-link';

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="wrap site-header-row">
        <Link href="/" className="brand">
          <span className="brand-mark" aria-hidden="true">T</span>
          <span>Thai UI Library</span>
        </Link>
        <nav aria-label="Main" className="site-nav">
          <NavLink href="/flavors">Page types</NavLink>
          <NavLink href="/about">About</NavLink>
        </nav>
      </div>
    </header>
  );
}
