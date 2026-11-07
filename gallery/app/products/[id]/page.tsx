import type { Metadata } from 'next';
import Link from 'next/link';
import ScreenGrid from '@/components/screen-grid';
import PublicLimit from '@/components/public-limit';
import { productTeaser } from '@/lib/browse-context';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { categoryName } from '@/lib/words';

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
  const { total, results } = productTeaser(id);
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

      <ScreenGrid screens={results} context={{ kind: 'product', productId: id }} />

      {total > results.length ? (
        <PublicLimit
          title={`ตัวอย่างสาธารณะ ${results.length.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} หน้าจอ`}
          detail="ส่วนที่เหลือสำหรับสมาชิก ซึ่งยังไม่เปิดให้บริการ"
        />
      ) : null}
    </div>
  );
}
