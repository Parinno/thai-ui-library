import Link from 'next/link';
import type { FlavorSummary } from '@/lib/flavor-previews';
import { withDevice } from '@/lib/device-mode';
import { flavorPreviewFrame } from '@/lib/tile-frames';
import { count, screensLabel } from '@/lib/words';
import ScreenImage from './screen-image';

const NAMES_SHOWN = 3;

// A task on the home page: the preview of its page type with the most Screens, the task's name and
// counts, and the first few page types in it. Opens that task's section of the page-type index.
export default function TaskCard({ id, title, flavors, priority = false }: {
  id: string; title: string; flavors: FlavorSummary[]; priority?: boolean;
}) {
  const lead = flavors.find((flavor) => flavor.preview);
  const device = flavors[0].device;
  const screens = flavors.reduce((sum, flavor) => sum + flavor.screenCount, 0);
  // "and 1 more" says less than the name it hides, so a list one over the limit is shown whole.
  const shown = flavors.length <= NAMES_SHOWN + 1 ? flavors : flavors.slice(0, NAMES_SHOWN);
  const names = shown.map((flavor) => flavor.title).join(', ');
  const more = flavors.length - shown.length;
  return (
    <Link href={withDevice(`/flavors#${id}`, device)} className={`flavor-card task-card flavor-card-${device}`}>
      <span className="well" style={{ aspectRatio: flavorPreviewFrame[device].aspectRatio }}>
        {lead?.preview ? (
          <ScreenImage
            src={lead.preview.src}
            alt=""
            width={lead.preview.width}
            height={lead.preview.height}
            style={{ objectPosition: lead.preview.position }}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
          />
        ) : null}
      </span>
      <span className="card-text">
        <span className="card-title">{title}</span>
        <span className="card-data data">
          <span className="nowrap">{count(flavors.length)} {flavors.length === 1 ? 'page type' : 'page types'}</span>{' '}
          <span className="nowrap">· {screensLabel(screens)}</span>
        </span>
        <span className="task-card-names">{names}{more > 0 ? ` and ${count(more)} more` : ''}</span>
      </span>
    </Link>
  );
}
