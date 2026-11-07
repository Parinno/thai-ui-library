import type { Metadata } from 'next';
import Link from 'next/link';
import ScreenCard from '@/components/screen-card';
import MemberPrompt from '@/components/member-prompt';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { flavorTitle } from '@/lib/words';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  return {
    title: `${flavorTitle(flavor)} — ตัวอย่างหน้าจอ UI ไทย`,
    description: `ตัวอย่าง${flavorTitle(flavor)}จากผลิตภัณฑ์ดิจิทัลไทย ${flavor.screenCount.toLocaleString('th-TH')} หน้าจอในคลัง`,
  };
}

export default async function FlavorPage({ params }: Props) {
  const { id } = await params;
  const flavor = orNotFound(() => query.getFlavor({ access: ACCESS, id }));
  const { total, results } = query.searchScreens({ access: ACCESS, flavor: id, limit: 100 });

  return (
    <div className="wrap page">
      <nav aria-label="เส้นทาง" className="breadcrumb">
        <Link href="/flavors">ประเภทหน้า</Link>
      </nav>
      <header className="page-head">
        <h1>{flavorTitle(flavor)}</h1>
        {flavor.nameTh ? <p className="page-alt">{flavor.name}</p> : null}
        <p className="page-lead">{total.toLocaleString('th-TH')} หน้าจอในคลัง</p>
      </header>

      <div className="screen-grid">
        {results.map((screen, index) => <ScreenCard key={screen.id} screen={screen} priority={index < 4} />)}
      </div>

      {total > results.length ? (
        <MemberPrompt
          title={`แสดง ${results.length.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} หน้าจอ`}
          detail="สมาชิกดูได้ครบทุกหน้าจอ"
        />
      ) : null}
    </div>
  );
}
