'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';

type State = 'loading' | 'loaded' | 'failed';

// A Screen image that says when it is still loading or did not load, instead of a blank or broken box.
// `canRetry` adds a retry button; leave it off inside a link, where a button cannot go.
// With `sizes` the card uses next/image for width, height and lazy loading. The src stays the /img file:
// image optimization is off (next.config). Without `sizes`, the Screen viewer uses a plain img of the full file.
export default function ScreenImage({ canRetry = false, src, ...image }: ImgHTMLAttributes<HTMLImageElement> & { src: string; canRetry?: boolean }) {
  const ref = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<State>('loading');
  const [attempt, setAttempt] = useState(0);

  // The image can finish, or fail, before React attaches its handlers.
  useEffect(() => {
    const element = ref.current;
    if (element?.complete) setState(element.naturalWidth > 0 ? 'loaded' : 'failed');
  }, [attempt]);

  const shownSrc = attempt === 0 ? src : `${src}?attempt=${attempt}`;

  return (
    <span className="screen-image" data-state={state}>
      {state === 'failed' ? (
        <span className="screen-image-failed" role={canRetry ? 'alert' : undefined}>
          <span>Image didn't load</span>
          {canRetry ? (
            <button type="button" className="button button-quiet" onClick={() => { setState('loading'); setAttempt((count) => count + 1); }}>
              Try again
            </button>
          ) : null}
        </span>
      ) : (
        image.sizes ? (
          <Image
            {...image}
            ref={ref}
            key={attempt}
            src={shownSrc}
            alt={image.alt ?? ''}
            width={Number(image.width)}
            height={Number(image.height)}
            sizes={image.sizes}
            onLoad={() => setState('loaded')}
            onError={() => setState('failed')}
          />
        ) : (
          <img
            {...image}
            ref={ref}
            key={attempt}
            src={shownSrc}
            onLoad={() => setState('loaded')}
            onError={() => setState('failed')}
          />
        )
      )}
      {state === 'loading' ? <span className="screen-image-loading" aria-hidden="true" /> : null}
    </span>
  );
}
