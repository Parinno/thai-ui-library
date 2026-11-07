import Link from 'next/link';

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap site-footer-row">
        <p>Thai UI Library เป็นคลังอ้างอิงอิสระ ไม่มีส่วนเกี่ยวข้องกับผลิตภัณฑ์ที่แสดงในหน้าจอ</p>
        <nav aria-label="ลิงก์ท้ายหน้า">
          <Link href="/about">เกี่ยวกับ</Link>
          <Link href="/takedown">ขอให้นำออก</Link>
        </nav>
      </div>
    </footer>
  );
}
