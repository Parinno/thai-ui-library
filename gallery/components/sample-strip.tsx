import { libraryInfo } from '@/lib/library';

export default function SampleStrip() {
  if (!libraryInfo().sample) return null;
  return (
    <aside className="sample-strip" aria-label="ข้อมูลตัวอย่าง">
      <p className="wrap">
        <strong>ข้อมูลตัวอย่าง</strong>
        <span>หน้าจอในชุดนี้มาจากการเก็บภาพทดลอง ยังไม่ใช่คลังฉบับเต็ม</span>
      </p>
    </aside>
  );
}
