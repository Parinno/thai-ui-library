'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="wrap page prose">
      <header className="page-head">
        <h1>เปิดหน้านี้ไม่สำเร็จ</h1>
      </header>
      <button type="button" className="button" onClick={reset}>ลองอีกครั้ง</button>
    </div>
  );
}
