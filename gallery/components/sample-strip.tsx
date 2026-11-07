import { libraryInfo } from '@/lib/library';

export default function SampleStrip() {
  if (!libraryInfo().sample) return null;
  return (
    <div className="sample-strip">
      <p className="wrap">
        <strong>ข้อมูลตัวอย่าง</strong>
        <span>หน้าจอในชุดนี้มาจากการเก็บภาพทดลอง ยังไม่ใช่คลังฉบับเต็ม</span>
      </p>
    </div>
  );
}
