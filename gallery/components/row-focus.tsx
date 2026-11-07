'use client';

import { useEffect } from 'react';

// On phones the filter and task rows scroll sideways. The browser leaves a focused option that is
// partly past the screen edge where it is, so bring it fully into view (clear of the row's end fade).
export default function RowFocus() {
  useEffect(() => {
    function onFocusIn(event: FocusEvent) {
      const option = (event.target as HTMLElement).closest('.filter-options > li');
      if (!option) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      option.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    }
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);
  return null;
}
