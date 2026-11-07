import type { Metadata } from 'next';
import FlavorFinder from '@/components/flavor-finder';
import FlavorCard from '@/components/flavor-card';
import { flavorsHref } from '@/lib/browse-context';
import { otherDevice, readDevice } from '@/lib/device-mode';
import { flavorSummaries } from '@/lib/flavor-previews';
import { count, viewportLabel } from '@/lib/words';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page types',
  description: 'Kinds of UI Screen in Thai digital products, such as fund lists, fee schedules and article pages.',
  alternates: { canonical: '/flavors' },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function FlavorsPage({ searchParams }: Props) {
  const params = await searchParams;
  const { q } = params;
  const initialText = (Array.isArray(q) ? q[0] : q) ?? '';
  const device = readDevice(params);
  const other = otherDevice(device);
  const flavors = flavorSummaries(device);
  // Page types captured only on the other device are not listed here; say so, and how to see them.
  const shownIds = new Set(flavors.map((flavor) => flavor.id));
  const otherOnly = flavorSummaries(other).filter((flavor) => !shownIds.has(flavor.id));
  const cards = Object.fromEntries(flavors.map((flavor, index) => [flavor.id, <FlavorCard key={flavor.id} flavor={flavor} priority={index < 6} />]));

  return (
    <div className="wrap page">
      {flavors.length === 0 ? (
        <>
          <header className="page-head"><h1>Page types</h1></header>
          <p className="empty">The library has no page types with {viewportLabel[device]} Screens yet.</p>
        </>
      ) : (
        <FlavorFinder title="Page types" flavors={flavors} cards={cards} initialText={initialText} device={device} />
      )}
      {otherOnly.length > 0 ? (
        <p className="other-device-note">
          {count(otherOnly.length)} more {otherOnly.length === 1 ? 'page type has' : 'page types have'} {viewportLabel[other]} Screens only.{' '}
          <Link href={flavorsHref(other)} className="text-link">Show {viewportLabel[other]} page types</Link>
        </p>
      ) : null}
    </div>
  );
}
