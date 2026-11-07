import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: { absolute: 'Page not found' },
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="wrap page prose">
      <header className="page-head">
        <h1>Page not found</h1>
      </header>
      <p><Link href="/website" className="button">Browse Products</Link></p>
    </div>
  );
}
