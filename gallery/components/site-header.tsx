import Link from 'next/link';

export default function SiteHeader() {
  return (
    <header className="site-header">
      <div className="wrap site-header-row">
        <Link href="/" className="brand">
          <span className="brand-mark" aria-hidden="true">ก</span>
          <span>Thai UI Library</span>
        </Link>
        <nav aria-label="เมนูหลัก" className="site-nav">
          <Link href="/flavors">ประเภทหน้า</Link>
          <Link href="/about">เกี่ยวกับ</Link>
        </nav>
        <Link href="/login" className="button button-quiet site-login">เข้าสู่ระบบ</Link>
      </div>
    </header>
  );
}
