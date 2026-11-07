import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: { absolute: 'ไม่พบหน้านี้' },
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="wrap page prose">
      <header className="page-head">
        <h1>ไม่พบหน้านี้</h1>
      </header>
      <p><Link href="/flavors" className="button">ดูตามประเภทหน้า</Link></p>
    </div>
  );
}
