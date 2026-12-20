'use client';

import { useCallback, useEffect, useRef, useState, ViewTransition, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import ScreenImage from './screen-image';

type Edges = { left: boolean; right: boolean };

/* ─────────────────────────────────────────────────────────
 * ANIMATION STORYBOARD (CSS in globals.css, durations in design.md)
 *
 *    0ms   card image (list page) → stage image: same view-transition name
 *  260ms   image settles in the stage (--dur-morph, --ease-out); Back reverses it
 *
 *    0ms   "View full size" pressed: the image grows from its fitted box to its own size,
 *          inside the stage, which clips it (transform only, so nothing else on the page moves
 *          or is covered); "Fit to screen" plays it back. A second press mid-way takes over.
 *  260ms   settled; focus is already on the stage, so arrow keys pan at once
 *
 *  prefers-reduced-motion: every step is instant
 * ───────────────────────────────────────────────────────── */

// The Screen image in the stage, with a toolbar on top: the list stepper (passed in) and, when the
// page shrinks the image, a toggle to see it at its own pixel size. Zoomed, the image pans sideways:
// by swipe, scrollbar, arrow keys or the Pan buttons; shading on an edge shows there is more that way.
// Escape fits it again.
export default function ScreenViewer({ src, alt, width, height, viewport, viewName, stepper }: {
  src: string; alt: string; width: number; height: number; viewport: 'desktop' | 'mobile';
  viewName: string; stepper?: ReactNode;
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
    // Compare with the file's own width: the public file can be smaller than the captured size.
    const measure = () => {
      const image = element.querySelector('img');
      if (image && !isZoomed) setIsShrunk(image.naturalWidth > 0 && image.clientWidth < image.naturalWidth * 0.9);
      measureEdges();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    element.addEventListener('load', measure, true);
    return () => { observer.disconnect(); element.removeEventListener('load', measure, true); };
  }, [width, isZoomed, measureEdges]);

  const zoomMotion = useRef<Animation | null>(null);
  const setZoom = useCallback((zoomed: boolean) => {
    const image = stage.current?.querySelector('img');
    zoomMotion.current?.cancel();
    const before = image?.getBoundingClientRect();
    flushSync(() => setIsZoomed(zoomed));
    if (!image || !before || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Play the size change from the old box to the new one (FLIP), clipped by the stage.
    const after = image.getBoundingClientRect();
    if (after.width === 0) return;
    const scale = before.width / after.width;
    const tokens = getComputedStyle(document.documentElement);
    // The built CSS may write the duration in seconds (".26s"), so read either unit.
    const duration = tokens.getPropertyValue('--dur-morph').trim();
    const durationMs = duration.endsWith('ms') ? parseFloat(duration) : parseFloat(duration) * 1000;
    zoomMotion.current = image.animate(
      [{ transform: `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(${scale})` }, { transform: 'none' }],
      { duration: durationMs, easing: tokens.getPropertyValue('--ease-out').trim() },
    );
    // A transform changes how far the stage can scroll, so read the edges again once it ends.
    zoomMotion.current.finished.then(measureEdges, () => {});
  }, [measureEdges]);

  useEffect(() => {
    if (!isZoomed) return;
    // Focus the zoomed image so arrow keys pan it straight away.
    stage.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setZoom(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isZoomed, setZoom]);

  function pan(direction: -1 | 1) {
    const element = stage.current;
    if (element) element.scrollBy({ left: direction * element.clientWidth * 0.8, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }

  return (
    <figure className={`viewer${isZoomed ? ' is-zoomed' : ''}`}>
      <div className="viewer-tools">
        {/* Zoomed, the arrows pan the image, so the list stepper steps aside. */}
        {isZoomed ? null : stepper}
        <div className="viewer-tools-end">
          {isZoomed ? (
            <>
              <button type="button" className="button button-quiet button-icon" aria-label="Pan left" title="Pan left" disabled={!more.left} onClick={() => pan(-1)}>
                <span aria-hidden="true">⇠</span>
              </button>
              <button type="button" className="button button-quiet button-icon" aria-label="Pan right" title="Pan right" disabled={!more.right} onClick={() => pan(1)}>
                <span aria-hidden="true">⇢</span>
              </button>
            </>
          ) : null}
          {isShrunk || isZoomed ? (
            <button type="button" className="button" aria-pressed={isZoomed} onClick={() => setZoom(!isZoomed)}>
              {isZoomed ? 'Fit to screen' : 'View full size'}
            </button>
          ) : null}
        </div>
      </div>
      <div className="stage-frame" data-more-left={isZoomed && more.left ? '' : undefined} data-more-right={isZoomed && more.right ? '' : undefined}>
        <div
          ref={stage}
          className={`stage stage-${viewport}${isZoomed ? ' is-zoomed' : ''}`}
          onScroll={isZoomed ? measureEdges : undefined}
          // Zoomed, the stage scrolls sideways; arrow keys then scroll it instead of changing Screen.
          tabIndex={isZoomed ? 0 : undefined}
          role={isZoomed ? 'region' : undefined}
          aria-label={isZoomed ? 'Full-size image' : undefined}
          data-scroll-region={isZoomed ? '' : undefined}
        >
          <ViewTransition name={viewName} share="screen-morph" default="none">
            <ScreenImage src={src} alt={alt} width={width} height={height} decoding="async" fetchPriority="high" canRetry />
          </ViewTransition>
        </div>
      </div>
    </figure>
  );
}
