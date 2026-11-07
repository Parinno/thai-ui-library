'use client';

import { useEffect, useRef } from 'react';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="wrap page prose" role="alert">
      <header className="page-head">
        <h1 ref={heading} tabIndex={-1}>เปิดหน้านี้ไม่สำเร็จ</h1>
      </header>
      <button type="button" className="button" onClick={reset}>ลองอีกครั้ง</button>
    </div>
  );
}
