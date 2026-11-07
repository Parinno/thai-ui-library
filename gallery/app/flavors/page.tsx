import type { Metadata } from 'next';
import Link from 'next/link';
import MemberPrompt from '@/components/member-prompt';
import { ACCESS, query } from '@/lib/library';
import { flavorTitle } from '@/lib/words';

export const metadata: Metadata = {
  title: 'ประเภทหน้า',
  description: 'ประเภทของหน้าจอ UI ในผลิตภัณฑ์ดิจิทัลไทย เช่น หน้ารายการกองทุน หน้าชำระเงิน และขั้นตอน OTP',
};

export default function FlavorsPage() {
  const flavors = [...query.listFlavors({ access: ACCESS })].sort((a, b) => b.screenCount - a.screenCount);

  return (
    <div className="wrap page">
      <header className="page-head">
        <h1>ประเภทหน้า</h1>
        <p className="page-lead">{flavors.length.toLocaleString('th-TH')} ประเภท จัดตามลักษณะของหน้าจอ</p>
      </header>

      <MemberPrompt title="ค้นหาหน้าจอด้วยข้อความ" detail="สำหรับสมาชิก" />

      {flavors.length === 0 ? (
        <p className="empty">ยังไม่มีประเภทหน้าในคลัง</p>
      ) : (
        <ul className="flavor-grid">
          {flavors.map((flavor) => {
            const [preview] = query.searchScreens({ access: ACCESS, flavor: flavor.id, limit: 1 }).results;
            return (
              <li key={flavor.id}>
                <Link href={`/flavors/${flavor.id}`} className="flavor-card">
                  <span className={`flavor-card-preview screen-card-frame-${preview.viewport}`}>
                    <img src={preview.imageUrl} alt="" loading="lazy" decoding="async" />
                  </span>
                  <span className="flavor-card-body">
                    <span className="flavor-card-title">{flavorTitle(flavor)}</span>
                    {flavor.nameTh ? <span className="flavor-card-alt">{flavor.name}</span> : null}
                    <span className="flavor-card-count">{flavor.screenCount.toLocaleString('th-TH')} หน้าจอ</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
