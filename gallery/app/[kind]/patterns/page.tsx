import type { Metadata } from 'next';
import FlavorFinder from '@/components/flavor-finder';
import FlavorCard from '@/components/flavor-card';
import { DEFAULT_DEVICE } from '@/lib/device-mode';
import { flavorSummaries } from '@/lib/flavor-previews';
import { kindOrNotFound } from '@/lib/kind-route';
import { openLibrary } from '@/lib/library';
import { kindDevice, kindLabel } from '@/lib/product-kinds';

type Props = {
  params: Promise<{ kind: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const kind = kindOrNotFound((await params).kind);
  return {
    title: `${kindLabel[kind]} patterns`,
    description: `Kinds of UI Screen in Thai ${kindLabel[kind]} Products, such as fund lists, fee schedules and article pages.`,
    alternates: { canonical: `/${kind}/patterns` },
  };
}

export default async function PageTypesPage({ params, searchParams }: Props) {
  const kind = kindOrNotFound((await params).kind);
  const search = await searchParams;
  const { q } = search;
  const initialText = (Array.isArray(q) ? q[0] : q) ?? '';
  await openLibrary();
  const flavors = flavorSummaries(kind, kindDevice(kind, DEFAULT_DEVICE));
  const cards = Object.fromEntries(flavors.map((flavor, index) => [flavor.id, <FlavorCard key={flavor.id} flavor={flavor} priority={index < 6} />]));

  return (
    <div className="wrap page">
      {flavors.length === 0 ? (
        <>
          <header className="page-head catalogue-head"><h1>Patterns</h1></header>
          <p className="empty">No patterns yet</p>
        </>
      ) : (
        <FlavorFinder title="Patterns" productKind={kind} flavors={flavors} cards={cards} initialText={initialText} />
      )}
    </div>
  );
}
