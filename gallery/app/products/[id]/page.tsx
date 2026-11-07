import type { Metadata } from 'next';
import Link from 'next/link';
import ScreenCard from '@/components/screen-card';
import MemberPrompt from '@/components/member-prompt';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { categoryName } from '@/lib/words';

const TEASER_SIZE = 6;

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const product = orNotFound(() => query.getProduct({ access: ACCESS, id }));
  return {
    title: `${product.name} — หน้าจอ UI`,
    description: `ตัวอย่างหน้าจอของ ${product.name} (${product.domain}) ในคลังอ้างอิง UI ไทย`,
  };
}

export default async function ProductPage({ params }: Props) {
  const { id } = await params;
  const product = orNotFound(() => query.getProduct({ access: ACCESS, id }));
  const { total, results } = query.searchScreens({ access: ACCESS, product: id, limit: TEASER_SIZE });
  const category = categoryName(product.category);

  return (
    <div className="wrap page">
      <nav aria-label="เส้นทาง" className="breadcrumb">
        <Link href="/flavors">ประเภทหน้า</Link>
      </nav>
      <header className="page-head">
        <h1>{product.name}</h1>
        {product.name !== product.domain ? <p className="page-alt">{product.domain}</p> : null}
        <p className="page-lead">
          {category ? `${category} · ` : ''}{total.toLocaleString('th-TH')} หน้าจอในคลัง
        </p>
      </header>

      <div className="screen-grid">
        {results.map((screen, index) => <ScreenCard key={screen.id} screen={screen} priority={index < 4} />)}
      </div>

      {total > results.length ? (
        <MemberPrompt
          title={`แสดง ${results.length.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} หน้าจอ`}
          detail="สมาชิกดูหน้าจอทั้งหมดของผลิตภัณฑ์นี้ได้"
        />
      ) : null}
    </div>
  );
}
