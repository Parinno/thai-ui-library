import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ขอให้นำภาพออก',
  description: 'ช่องทางขอให้นำหน้าจอของผลิตภัณฑ์ออกจาก Thai UI Library',
};

export default function TakedownPage() {
  return (
    <div className="wrap page prose">
      <header className="page-head">
        <h1>ขอให้นำภาพออก</h1>
      </header>
      <p className="notice">แบบฟอร์มขอให้นำภาพออกยังไม่เปิดใช้งาน</p>
    </div>
  );
}
