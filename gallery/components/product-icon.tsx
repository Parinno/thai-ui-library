// A Product's logo on a light neutral tile, padded and fitted whole, so a dark or a transparent logo
// reads on our dark theme. With no logo, the first letter of its name on a tinted tile.
// A logo is never drawn larger than twice its own size: many sites only publish a 16 or 32 px favicon,
// and stretching that across the large tile turns it into blocks.
type Props = { name: string; iconUrl: string | null; iconWidth: number | null; iconHeight: number | null; size: 'large' | 'small' };

export default function ProductIcon({ name, iconUrl, iconWidth, iconHeight, size }: Props) {
  return (
    <span className={`product-icon product-icon-${size}${iconUrl ? ' has-logo' : ''}`} aria-hidden="true">
      {iconUrl
        // eslint-disable-next-line @next/next/no-img-element -- a small file, possibly an SVG, that the optimiser should not touch
        ? <img src={iconUrl} alt="" width={iconWidth ?? undefined} height={iconHeight ?? undefined} decoding="async"
            style={iconWidth ? { maxWidth: `${iconWidth * 2}px` } : undefined} />
        : [...name][0].toUpperCase()}
    </span>
  );
}
