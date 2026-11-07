import Link from 'next/link';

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
