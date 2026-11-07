import type { Metadata } from 'next';
import FlavorFinder, { type FinderFlavor } from '@/components/flavor-finder';
import { ACCESS, query } from '@/lib/library';
import { flavorPreviewFrame } from '@/lib/tile-frames';
import { flavorTitle } from '@/lib/words';

export const metadata: Metadata = {
  title: 'ประเภทหน้า',
  description: 'ประเภทของหน้าจอ UI ในผลิตภัณฑ์ดิจิทัลไทย เช่น หน้ารายการกองทุน ตารางค่าธรรมเนียม และหน้าแสดงข้อผิดพลาด',
  alternates: { canonical: '/flavors' },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function FlavorsPage({ searchParams }: Props) {
  const { q } = await searchParams;
  const initialText = (Array.isArray(q) ? q[0] : q) ?? '';

  const flavors: FinderFlavor[] = [...query.listFlavors({ access: ACCESS })]
    .sort((a, b) => b.screenCount - a.screenCount)
    .map((flavor) => {
      const english = flavor.nameTh ? flavor.name : null;
      if (flavor.screenCount < 2) return { id: flavor.id, title: flavorTitle(flavor), english, screenCount: flavor.screenCount, preview: null };
      const [first] = query.searchScreens({ access: ACCESS, flavor: flavor.id, limit: 1 }).results;
      const size = query.getScreenSize({ access: ACCESS, id: first.id });
      return {
        id: flavor.id,
        title: flavorTitle(flavor),
        english,
        screenCount: flavor.screenCount,
        preview: { src: first.imageUrl, width: size.width, height: size.height, isCropped: size.height / size.width > flavorPreviewFrame.heightPerWidth },
      };
    });

  return (
    <div className="wrap page">
      <header className="page-head">
        <h1>ประเภทหน้า</h1>
      </header>
      {flavors.length === 0 ? (
        <p className="empty">ยังไม่มีประเภทหน้าในคลัง</p>
      ) : (
        <FlavorFinder flavors={flavors} initialText={initialText} previewAspectRatio={flavorPreviewFrame.aspectRatio} />
      )}
    </div>
  );
}
