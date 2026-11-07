'use client';

import { useEffect, useRef, useState } from 'react';
import ScreenImage from './screen-image';

// The Screen image, fitted to the page, with a toggle to see the same image at its own pixel size
// when the page shrinks it (mostly on phones). Escape fits it again.
export default function ScreenViewer({ src, alt, width, height, viewport }: {
  src: string; alt: string; width: number; height: number; viewport: 'desktop' | 'mobile';
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isShrunk, setIsShrunk] = useState(false);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => {
      const image = element.querySelector('img');
      if (image && !isZoomed) setIsShrunk(image.clientWidth > 0 && image.clientWidth < width * 0.9);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener('load', measure, true);
    return () => { observer.disconnect(); element.removeEventListener('load', measure, true); };
  }, [width, isZoomed]);

  useEffect(() => {
    if (!isZoomed) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setIsZoomed(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isZoomed]);

  return (
    <figure className="viewer">
      {isShrunk || isZoomed ? (
        <div className="viewer-tools">
          <button type="button" className="button button-quiet" aria-pressed={isZoomed} onClick={() => setIsZoomed((zoomed) => !zoomed)}>
            {isZoomed ? 'ย่อให้พอดี' : 'ขยายเต็มขนาดภาพ'}
          </button>
        </div>
      ) : null}
      <div
        ref={stage}
        className={`stage stage-${viewport}${isZoomed ? ' is-zoomed' : ''}`}
        // Zoomed, the stage scrolls sideways; arrow keys then scroll it instead of changing Screen.
        tabIndex={isZoomed ? 0 : undefined}
        role={isZoomed ? 'region' : undefined}
        aria-label={isZoomed ? 'ภาพขยาย เลื่อนดูได้' : undefined}
        data-scroll-region={isZoomed ? '' : undefined}
      >
        <ScreenImage src={src} alt={alt} width={width} height={height} decoding="async" canRetry />
      </div>
    </figure>
  );
}
