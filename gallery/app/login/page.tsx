import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'เข้าสู่ระบบ',
  description: 'เข้าสู่ระบบสมาชิก Thai UI Library',
};

export default function LoginPage() {
  return (
    <div className="wrap page prose">
      <header className="page-head">
        <h1>เข้าสู่ระบบ</h1>
      </header>
      <p className="notice">ระบบสมาชิกยังไม่เปิดให้ใช้งาน</p>
    </div>
  );
}
