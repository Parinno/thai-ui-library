import Link from 'next/link';

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap site-footer-row">
        <p>Thai UI Library is an independent reference, not affiliated with any product shown.</p>
        <nav aria-label="Footer">
          <Link href="/about">About</Link>
          <Link href="/takedown">Request removal</Link>
        </nav>
      </div>
    </footer>
  );
}
