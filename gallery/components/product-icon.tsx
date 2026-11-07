// A Product's logo on a light neutral tile, padded and fitted whole, so a dark or a transparent logo
// reads on our dark theme. With no logo, the first letter of its name on a tinted tile.
type Props = { name: string; iconUrl: string | null; iconWidth: number | null; iconHeight: number | null; size: 'large' | 'small' };

export default function ProductIcon({ name, iconUrl, iconWidth, iconHeight, size }: Props) {
  return (
    <span className={`product-icon product-icon-${size}${iconUrl ? ' has-logo' : ''}`} aria-hidden="true">
      {iconUrl
        // eslint-disable-next-line @next/next/no-img-element -- a small file, possibly an SVG, that the optimiser should not touch
        ? <img src={iconUrl} alt="" width={iconWidth ?? undefined} height={iconHeight ?? undefined} decoding="async" />
        : [...name][0].toUpperCase()}
    </span>
  );
}
