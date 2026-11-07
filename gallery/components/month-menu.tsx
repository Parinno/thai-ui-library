'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { monthName } from '@/lib/words';

// The capture month: a menu of the months to switch to. It closes on Escape and on a click outside it.
export default function MonthMenu({ month, months, hrefs }: { month: string; months: string[]; hrefs: Record<string, string> }) {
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
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, []);

  return (
    <details ref={menu} className="month-menu">
      <summary className="month-menu-current">{monthName(month)}<span className="month-menu-chevron" aria-hidden="true" /></summary>
      <ul>
        {months.map((candidate) => (
          <li key={candidate}><Link href={hrefs[candidate]} aria-current={candidate === month ? 'true' : undefined}>{monthName(candidate)}</Link></li>
        ))}
      </ul>
    </details>
  );
}
