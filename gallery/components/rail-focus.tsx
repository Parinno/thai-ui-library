'use client';

import { useEffect } from 'react';

// On a swipeable rail, a card reached by Tab can sit mostly past the screen edge, and the browser
// leaves a partly visible card where it is. Bring the whole card into view.
export default function RailFocus() {
  useEffect(() => {
    function onFocusIn(event: FocusEvent) {
      const card = (event.target as HTMLElement).closest('.is-rail > li');
      if (!card) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
    }
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);
  return null;
}
