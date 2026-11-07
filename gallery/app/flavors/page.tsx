import type { Metadata } from 'next';
import FlavorFinder from '@/components/flavor-finder';
import FlavorCard from '@/components/flavor-card';
import { flavorSummaries } from '@/lib/flavor-previews';

export const metadata: Metadata = {
  title: 'Page types',
  description: 'Kinds of UI Screen in Thai digital products, such as fund lists, fee schedules and article pages.',
  alternates: { canonical: '/flavors' },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function FlavorsPage({ searchParams }: Props) {
  const { q } = await searchParams;
  const initialText = (Array.isArray(q) ? q[0] : q) ?? '';
  const flavors = flavorSummaries();
  const cards = Object.fromEntries(flavors.map((flavor, index) => [flavor.id, <FlavorCard key={flavor.id} flavor={flavor} priority={index < 6} />]));

  return (
    <div className="wrap page">
      <header className="page-head">
        <h1>Page types</h1>
      </header>
      {flavors.length === 0 ? (
        <p className="empty">The library has no page types yet.</p>
      ) : (
        <FlavorFinder flavors={flavors} cards={cards} initialText={initialText} />
      )}
    </div>
  );
}
