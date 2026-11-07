import Link from 'next/link';
import ScreenCard from '@/components/screen-card';
import { ACCESS, query } from '@/lib/library';
import { flavorTitle } from '@/lib/words';

export default function HomePage() {
  const flavors = query.listFlavors({ access: ACCESS });
  const productCount = query.listProducts({ access: ACCESS }).length;
  const screenCount = flavors.reduce((sum, flavor) => sum + flavor.screenCount, 0);
  const { results: sample } = query.searchScreens({ access: ACCESS, limit: 8 });
  const popularFlavors = [...flavors].sort((a, b) => b.screenCount - a.screenCount).slice(0, 8);

  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
          <p className="eyebrow">คลังอ้างอิง UI ของผลิตภัณฑ์ดิจิทัลไทย</p>
          <h1>ดูว่าผลิตภัณฑ์ไทยออกแบบแต่ละหน้าจออย่างไร</h1>
          <p className="hero-lead">
            หน้าจอจริงจากเว็บไซต์ของธนาคาร ร้านค้า และบริการภาครัฐ จัดตามประเภทหน้า
            ให้นักออกแบบและเอเจนต์ AI ใช้เป็นข้อมูลอ้างอิงก่อนลงมือออกแบบ
          </p>
          <div className="hero-actions">
            <Link href="/flavors" className="button">ดูตามประเภทหน้า</Link>
            <Link href="/about" className="button button-quiet">เกี่ยวกับคลังนี้</Link>
          </div>
          <dl className="stats">
            <div><dt>หน้าจอ</dt><dd>{screenCount.toLocaleString('th-TH')}</dd></div>
            <div><dt>ผลิตภัณฑ์</dt><dd>{productCount.toLocaleString('th-TH')}</dd></div>
            <div><dt>ประเภทหน้า</dt><dd>{flavors.length.toLocaleString('th-TH')}</dd></div>
          </dl>
          </div>
          {sample.length >= 3 ? (
            <div className="hero-collage" aria-hidden="true">
              {sample.slice(0, 3).map((screen) => (
                <img key={screen.id} src={screen.imageUrl} alt="" decoding="async" />
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <h2>ตัวอย่างหน้าจอ</h2>
            <Link href="/flavors" className="text-link">ดูทั้งหมด</Link>
          </div>
          {sample.length === 0 ? (
            <p className="empty">ยังไม่มีหน้าจอในคลัง</p>
          ) : (
            <div className="screen-grid">
              {sample.map((screen, index) => <ScreenCard key={screen.id} screen={screen} priority={index < 4} />)}
            </div>
          )}
        </div>
      </section>

      {popularFlavors.length > 0 ? (
        <section className="section section-tinted">
          <div className="wrap">
            <div className="section-head">
              <h2>ประเภทหน้า</h2>
              <Link href="/flavors" className="text-link">ดูทั้งหมด</Link>
            </div>
            <ul className="chip-list">
              {popularFlavors.map((flavor) => (
                <li key={flavor.id}>
                  <Link href={`/flavors/${flavor.id}`} className="chip">
                    {flavorTitle(flavor)}
                    <span className="chip-count">{flavor.screenCount.toLocaleString('th-TH')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
    </>
  );
}
