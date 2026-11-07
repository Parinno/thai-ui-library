'use client';

import { useEffect, useRef } from 'react';

// On phones a filter row scrolls sideways, so the chosen option can sit past the screen edge after a
// reload or a shared link. Scroll the row (not the page) so the chosen option shows.
export default function SelectedInView({ selected }: { selected: string }) {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = marker.current?.parentElement?.querySelector<HTMLElement>('.filter-options');
    const option = row?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!row || !option || row.scrollWidth <= row.clientWidth) return;
    const rowBox = row.getBoundingClientRect();
    const box = option.getBoundingClientRect();
    if (box.left >= rowBox.left && box.right <= rowBox.right - 32) return;
    row.scrollLeft += box.left - rowBox.left - (rowBox.width - box.width) / 2;
  }, [selected]);
  return <span ref={marker} hidden />;
}
