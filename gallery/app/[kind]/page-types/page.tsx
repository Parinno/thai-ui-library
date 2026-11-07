import type { Metadata } from 'next';
import FlavorFinder from '@/components/flavor-finder';
import FlavorCard from '@/components/flavor-card';
import { otherDevice, readDevice } from '@/lib/device-mode';
import { flavorSummaries } from '@/lib/flavor-previews';
import { kindOrNotFound } from '@/lib/kind-route';
import { pageTypesHref } from '@/lib/links';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { count, viewportLabel } from '@/lib/words';
import Link from 'next/link';

type Props = {
  params: Promise<{ kind: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const kind = kindOrNotFound((await params).kind);
  return {
    title: `${kindLabel[kind]} page types`,
    description: `Kinds of UI Screen in Thai ${kindLabel[kind]} Products, such as fund lists, fee schedules and article pages.`,
    alternates: { canonical: `/${kind}/page-types` },
  };
}

export default async function PageTypesPage({ params, searchParams }: Props) {
  const kind = kindOrNotFound((await params).kind);
  const search = await searchParams;
  const { q } = search;
  const initialText = (Array.isArray(q) ? q[0] : q) ?? '';
  const device = kindDevice(kind, readDevice(search));
  const other = otherDevice(device);
  const flavors = flavorSummaries(kind, device);
  // Page types captured only on the other width are not listed here; say so, and how to see them. Only Website has two widths.
  const shownIds = new Set(flavors.map((flavor) => flavor.id));
  const otherOnly = kind === 'website' ? flavorSummaries(kind, other).filter((flavor) => !shownIds.has(flavor.id)) : [];
  const cards = Object.fromEntries(flavors.map((flavor, index) => [flavor.id, <FlavorCard key={flavor.id} flavor={flavor} priority={index < 6} />]));

  return (
    <div className="wrap page">
      {flavors.length === 0 ? (
        <>
          <header className="page-head"><h1>Page types</h1></header>
          <p className="empty">{kind === 'website' ? `The library has no page types with ${viewportLabel[device]} Screens yet.` : 'No page types yet'}</p>
        </>
      ) : (
        <FlavorFinder title="Page types" productKind={kind} flavors={flavors} cards={cards} initialText={initialText} device={device} />
      )}
      {otherOnly.length > 0 ? (
        <p className="other-device-note">
          {count(otherOnly.length)} more {otherOnly.length === 1 ? 'page type has' : 'page types have'} {viewportLabel[other]} Screens only.{' '}
          <Link href={pageTypesHref(kind, other)} className="text-link">Show {viewportLabel[other]} page types</Link>
        </p>
      ) : null}
    </div>
  );
}
