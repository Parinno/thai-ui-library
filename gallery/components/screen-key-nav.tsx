'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

// Left and right arrow keys move between the Screens of the list the visitor came from.
export default function ScreenKeyNav({ previousHref, nextHref }: { previousHref: string | null; nextHref: string | null }) {
  const router = useRouter();
  // After one key press, ignore more until the next Screen's links arrive; otherwise a quick
  // second press would step from the Screen being left, not the one being opened.
  const isMoving = useRef(false);

  useEffect(() => {
    isMoving.current = false;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [data-scroll-region]')) return;
      const href = event.key === 'ArrowLeft' ? previousHref : event.key === 'ArrowRight' ? nextHref : null;
      if (!href || isMoving.current) return;
      isMoving.current = true;
      router.push(href);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [router, previousHref, nextHref]);

  return null;
}
