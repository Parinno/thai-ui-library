import type { Metadata } from 'next';
import FlavorFinder, { type FinderFlavor } from '@/components/flavor-finder';
import { ACCESS, query } from '@/lib/library';
import { cropPosition, flavorPreviews } from '@/lib/representative-crops';
import { flavorPreviewFrame } from '@/lib/tile-frames';
import { flavorTitle } from '@/lib/words';

export const metadata: Metadata = {
  title: 'Page types',
  description: 'Kinds of UI Screen in Thai digital products, such as fund lists, fee schedules and error pages.',
  alternates: { canonical: '/flavors' },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function FlavorsPage({ searchParams }: Props) {
  const { q } = await searchParams;
  const initialText = (Array.isArray(q) ? q[0] : q) ?? '';

  const flavors: FinderFlavor[] = [...query.listFlavors({ access: ACCESS })]
    .sort((a, b) => b.screenCount - a.screenCount)
    .map((flavor) => {
      const thai = flavor.nameTh; // not shown, but still matched by the finder
      if (flavor.screenCount < 2) return { id: flavor.id, title: flavorTitle(flavor), thai, screenCount: flavor.screenCount, preview: null };
      // The hand-picked Screen if it is still in the public sample, otherwise the first one.
      const { results } = query.searchScreens({ access: ACCESS, flavor: flavor.id, limit: 100 });
      const first = results.find((result) => result.id === flavorPreviews[flavor.id]?.screen) ?? results[0];
      const size = query.getScreenSize({ access: ACCESS, id: first.id });
      return {
        id: flavor.id,
        title: flavorTitle(flavor),
        thai,
        screenCount: flavor.screenCount,
        preview: {
          src: first.imageUrl,
          width: size.width,
          height: size.height,
          isCropped: size.height / size.width > flavorPreviewFrame.heightPerWidth,
          position: cropPosition(first.id, size, flavorPreviewFrame.heightPerWidth),
        },
      };
    });

  return (
    <div className="wrap page">
      <header className="page-head">
        <h1>Page types</h1>
      </header>
      {flavors.length === 0 ? (
        <p className="empty">The library has no page types yet.</p>
      ) : (
        <FlavorFinder flavors={flavors} initialText={initialText} previewAspectRatio={flavorPreviewFrame.aspectRatio} />
      )}
    </div>
  );
}
