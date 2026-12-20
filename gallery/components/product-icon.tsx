'use client';

import { useState } from 'react';

// Fall back to the monogram when a captured logo is missing.
// A logo is never drawn larger than twice its own size: many sites only publish a 16 or 32 px favicon,
// and stretching that across the large tile turns it into blocks.
type Props = { name: string; iconUrl: string | null; iconWidth: number | null; iconHeight: number | null; size: 'large' | 'small'; priority?: boolean };

export default function ProductIcon({ name, iconUrl, iconWidth, iconHeight, size, priority = false }: Props) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const logo = iconUrl !== failedUrl ? iconUrl : null;
  return (
    <span className={`product-icon product-icon-${size}${logo ? ' has-logo' : ''}`} aria-hidden="true">
      {logo
        // eslint-disable-next-line @next/next/no-img-element -- a small file, possibly an SVG, that the optimiser should not touch
        ? <img src={logo} alt="" width={iconWidth ?? undefined} height={iconHeight ?? undefined} loading={priority ? 'eager' : 'lazy'} decoding="async"
            ref={(img) => {
              // The request may have failed before hydration.
              if (img?.complete && !img.naturalWidth) setFailedUrl(logo);
            }}
            onError={() => setFailedUrl(logo)}
            style={iconWidth ? { maxWidth: `${iconWidth * 2}px` } : undefined} />
        : [...name][0].toUpperCase()}
    </span>
  );
}
