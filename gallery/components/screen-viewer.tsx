'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ScreenImage from './screen-image';

type Edges = { left: boolean; right: boolean };

// The Screen image, fitted to the page, with a toggle to see the same image at its own pixel size
// when the page shrinks it (mostly on phones). Zoomed, the image pans sideways: by swipe, scrollbar,
// arrow keys or the ‹ › buttons; shading on an edge shows there is more that way. Escape fits it again.
export default function ScreenViewer({ src, alt, width, height, viewport }: {
  src: string; alt: string; width: number; height: number; viewport: 'desktop' | 'mobile';
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isShrunk, setIsShrunk] = useState(false);
  const [more, setMore] = useState<Edges>({ left: false, right: false });

  const measureEdges = useCallback(() => {
    const element = stage.current;
    if (!element) return;
    const hidden = element.scrollWidth - element.clientWidth;
    setMore({ left: element.scrollLeft > 1, right: element.scrollLeft < hidden - 1 });
  }, []);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => {
      const image = element.querySelector('img');
      if (image && !isZoomed) setIsShrunk(image.clientWidth > 0 && image.clientWidth < width * 0.9);
      measureEdges();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener('load', measure, true);
    return () => { observer.disconnect(); element.removeEventListener('load', measure, true); };
  }, [width, isZoomed, measureEdges]);

  useEffect(() => {
    if (!isZoomed) return;
    // Focus the zoomed image so arrow keys pan it straight away.
    stage.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setIsZoomed(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isZoomed]);

  function pan(direction: -1 | 1) {
    const element = stage.current;
    if (element) element.scrollBy({ left: direction * element.clientWidth * 0.8, behavior: 'smooth' });
  }

  return (
    <figure className={`viewer${isZoomed ? ' is-zoomed' : ''}`}>
      {isShrunk || isZoomed ? (
        <div className="viewer-tools">
          <button type="button" className={isZoomed ? 'button' : 'button button-quiet'} aria-pressed={isZoomed} onClick={() => setIsZoomed((zoomed) => !zoomed)}>
            {isZoomed ? 'ย่อให้พอดี' : 'ขยายเต็มขนาดภาพ'}
          </button>
          {isZoomed ? (
            <span className="viewer-pan">
              <button type="button" className="button button-quiet" aria-label="เลื่อนภาพไปทางซ้าย" disabled={!more.left} onClick={() => pan(-1)}>‹</button>
              <button type="button" className="button button-quiet" aria-label="เลื่อนภาพไปทางขวา" disabled={!more.right} onClick={() => pan(1)}>›</button>
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="stage-frame" data-more-left={isZoomed && more.left ? '' : undefined} data-more-right={isZoomed && more.right ? '' : undefined}>
        <div
          ref={stage}
          className={`stage stage-${viewport}${isZoomed ? ' is-zoomed' : ''}`}
          onScroll={isZoomed ? measureEdges : undefined}
          // Zoomed, the stage scrolls sideways; arrow keys then scroll it instead of changing Screen.
          tabIndex={isZoomed ? 0 : undefined}
          role={isZoomed ? 'region' : undefined}
          aria-label={isZoomed ? 'ภาพขยายเต็มขนาด' : undefined}
          data-scroll-region={isZoomed ? '' : undefined}
        >
          <ScreenImage src={src} alt={alt} width={width} height={height} decoding="async" canRetry />
        </div>
      </div>
    </figure>
  );
}
