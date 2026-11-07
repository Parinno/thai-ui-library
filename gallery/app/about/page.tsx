import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'เกี่ยวกับคลังนี้',
  description: 'Thai UI Library เป็นคลังอ้างอิงหน้าจอของผลิตภัณฑ์ดิจิทัลไทย เป็นอิสระและไม่มีส่วนเกี่ยวข้องกับผลิตภัณฑ์ที่แสดง',
};

export default function AboutPage() {
  return (
    <div className="wrap page prose">
      <header className="page-head">
        <h1>เกี่ยวกับ Thai UI Library</h1>
      </header>

      <p>
        Thai UI Library รวบรวมหน้าจอจริงจากผลิตภัณฑ์ดิจิทัลไทย จัดตามประเภทหน้า
        เพื่อให้นักออกแบบและเอเจนต์ AI เห็นว่าผลิตภัณฑ์ไทยแก้โจทย์ UI แต่ละแบบอย่างไรก่อนลงมือออกแบบเอง
      </p>
      <p>
        ภาพทุกภาพเก็บจากหน้าที่เปิดให้ทุกคนเข้าชมโดยไม่ต้องเข้าสู่ระบบ
        ใบหน้าที่ปรากฏในภาพถูกทำให้เบลอก่อนเผยแพร่ ภาพที่แสดงบนหน้านี้เป็นภาพความละเอียดต่ำที่มีลายน้ำ
      </p>

      <section className="notice" aria-labelledby="notice-title">
        <h2 id="notice-title">ไม่มีส่วนเกี่ยวข้องกับผลิตภัณฑ์ที่แสดง</h2>
        <p>
          Thai UI Library เป็นคลังอิสระ ไม่ได้เป็นพันธมิตร ผู้รับรอง หรือมีส่วนเกี่ยวข้องกับบริษัทหรือผลิตภัณฑ์ใด
          ที่ปรากฏในหน้าจอ ชื่อและเครื่องหมายการค้าเป็นของเจ้าของแต่ละราย
        </p>
      </section>

      <p>
        หากคุณเป็นเจ้าของผลิตภัณฑ์หรือพบข้อมูลส่วนบุคคลในภาพ <Link href="/takedown">ขอให้นำออกได้ที่นี่</Link>
      </p>
    </div>
  );
}
