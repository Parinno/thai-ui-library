'use client';

import { useEffect, useRef } from 'react';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <div className="wrap page prose" role="alert">
      <header className="page-head">
        <h1 ref={heading} tabIndex={-1}>This page didn't open</h1>
      </header>
      <button type="button" className="button" onClick={reset}>Try again</button>
    </div>
  );
}
