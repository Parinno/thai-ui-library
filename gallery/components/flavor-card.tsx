import Link from 'next/link';
import type { FlavorSummary } from '@/lib/flavor-previews';
import { flavorHref } from '@/lib/links';
import { flavorPreviewFrame } from '@/lib/tile-frames';
import { count, sectionsLabel } from '@/lib/words';
import ScreenImage from './screen-image';

// A pattern: the Section that stands for it, its name, and how many Sections and products it has.
export default function FlavorCard({ flavor, priority = false }: { flavor: FlavorSummary; priority?: boolean }) {
  return (
    <Link href={flavorHref(flavor.productKind, flavor.id)} className={`flavor-card flavor-card-${flavor.device}`}>
      <span className="card-text">
        <span className="card-title flavor-card-title"><span className="card-copy">{flavor.title}</span></span>
        <span className="card-data data flavor-card-count">
          {/* The dot ends the first pair, so a wrapped line never starts with it. */}
          <span className="card-copy"><span className="nowrap">{sectionsLabel(flavor.sectionCount)}{flavor.productCount !== null ? ' ·' : ''}</span>
          {flavor.productCount !== null ? <> <span className="nowrap">{count(flavor.productCount)} {flavor.productCount === 1 ? 'product' : 'products'}</span></> : null}</span>
        </span>
      </span>
      <span className="well" style={{ aspectRatio: flavorPreviewFrame[flavor.device].aspectRatio }}>
        {flavor.preview ? (
          <ScreenImage
            src={flavor.preview.src}
            alt=""
            width={flavor.preview.width}
            height={flavor.preview.height}
            style={{ objectPosition: flavor.preview.position }}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            sizes="(min-width: 56.25rem) 20vw, 50vw"
          />
        ) : null}
      </span>
    </Link>
  );
}
