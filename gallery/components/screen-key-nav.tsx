'use client';

import { useEffect } from 'react';
import { useScreenSteps } from './screen-steps';

// Arrow keys step through the list, unless focus is somewhere the arrows mean something else.
export default function ScreenKeyNav({ hrefs, position }: { hrefs: string[]; position: number }) {
  const step = useScreenSteps(hrefs, position);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [data-scroll-region]')) return;
      const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (direction !== 0 && step(direction)) event.preventDefault();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step]);
  return null;
}
