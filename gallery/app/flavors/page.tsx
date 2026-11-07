import type { Metadata } from 'next';
import Link from 'next/link';
import MemberPrompt from '@/components/member-prompt';
import { ACCESS, query } from '@/lib/library';
import { flavorPreviewFrame } from '@/lib/tile-frames';
import { flavorTitle } from '@/lib/words';

export const metadata: Metadata = {
  title: 'ประเภทหน้า',
  description: 'ประเภทของหน้าจอ UI ในผลิตภัณฑ์ดิจิทัลไทย เช่น หน้ารายการกองทุน ตารางค่าธรรมเนียม และหน้าแสดงข้อผิดพลาด',
};

export default function FlavorsPage() {
  const flavors = [...query.listFlavors({ access: ACCESS })].sort((a, b) => b.screenCount - a.screenCount);
  const withSeveralScreens = flavors.filter((flavor) => flavor.screenCount >= 2);
  const withOneScreen = flavors.filter((flavor) => flavor.screenCount < 2);

  return (
    <div className="wrap page">
      <header className="page-head">
        <h1>ประเภทหน้า</h1>
        <p className="page-lead">{flavors.length.toLocaleString('th-TH')} ประเภท จัดตามลักษณะของหน้าจอ</p>
      </header>

      <MemberPrompt title="ค้นหาหน้าจอด้วยข้อความ" detail="สำหรับสมาชิก" />

      {flavors.length === 0 ? (
        <p className="empty">ยังไม่มีประเภทหน้าในคลัง</p>
      ) : null}

      {withSeveralScreens.length > 0 ? (
        <ul className="flavor-grid">
          {withSeveralScreens.map((flavor) => {
            const [preview] = query.searchScreens({ access: ACCESS, flavor: flavor.id, limit: 1 }).results;
            const size = query.getScreenSize({ access: ACCESS, id: preview.id });
            const isCropped = size.height / size.width > flavorPreviewFrame.heightPerWidth;
            return (
              <li key={flavor.id}>
                <Link href={`/flavors/${flavor.id}`} className="flavor-card">
                  <span className={`flavor-card-preview${isCropped ? ' is-cropped' : ''}`} style={{ aspectRatio: flavorPreviewFrame.aspectRatio }}>
                    <img src={preview.imageUrl} alt="" width={size.width} height={size.height} loading="lazy" decoding="async" />
                  </span>
                  <span className="flavor-card-body">
                    <span className="flavor-card-title">{flavorTitle(flavor)}</span>
                    {flavor.nameTh ? <span className="flavor-card-alt" lang="en">{flavor.name}</span> : null}
                    <span className="flavor-card-count">{flavor.screenCount.toLocaleString('th-TH')} หน้าจอ</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      {withOneScreen.length > 0 ? (
        <section className="flavor-single" aria-labelledby="single-title">
          <h2 id="single-title">ประเภทที่มี 1 หน้าจอ</h2>
          <ul className="flavor-list">
            {withOneScreen.map((flavor) => (
              <li key={flavor.id}>
                <Link href={`/flavors/${flavor.id}`}>
                  <span>{flavorTitle(flavor)}</span>
                  {flavor.nameTh ? <span className="flavor-card-alt" lang="en">{flavor.name}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
