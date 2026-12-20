'use client';

import { useEffect, useRef, type ReactNode } from 'react';

// Both the month and catalogue menus keep their options as ordinary links.
export default function Disclosure({ className, summary, children }: {
  className: string; summary: ReactNode; children: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function close(event: Event) {
      const element = menu.current;
      if (!element?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        element.querySelector('summary')?.focus();
      } else if (event.target instanceof Node && element.contains(event.target)) {
        return;
      }
      element.open = false;
    }
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
    };
  }, []);

  return (
    <details ref={menu} className={className}>
      <summary>{summary}<span className="chevron" aria-hidden="true" /></summary>
      <ul onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('a') && menu.current) {
          menu.current.querySelector('summary')?.focus({ preventScroll: true });
          menu.current.open = false;
        }
      }}>{children}</ul>
    </details>
  );
}
