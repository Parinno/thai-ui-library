import type { Metadata } from 'next';
import { IBM_Plex_Sans_Thai } from 'next/font/google';
import SiteHeader from '@/components/site-header';
import SiteFooter from '@/components/site-footer';
import SampleStrip from '@/components/sample-strip';
import './globals.css';

// The pages read the published store on every request, so none of them are built ahead of time.
export const dynamic = 'force-dynamic';

const plexThai = IBM_Plex_Sans_Thai({
  weight: ['400', '500', '600', '700'],
  subsets: ['thai', 'latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Thai UI Library — คลังอ้างอิง UI ของผลิตภัณฑ์ดิจิทัลไทย', template: '%s · Thai UI Library' },
  description: 'หน้าจอจริงจากเว็บไซต์และผลิตภัณฑ์ดิจิทัลไทย จัดตามประเภทหน้า สำหรับนักออกแบบและเอเจนต์ AI ที่ต้องการดูว่าผลิตภัณฑ์ไทยแก้โจทย์ UI อย่างไร',
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={plexThai.className}>
      <body>
        <a className="skip-link" href="#main">ข้ามไปยังเนื้อหา</a>
        <SampleStrip />
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
