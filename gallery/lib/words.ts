// Thai wording and formatting for what the library data says.

export const viewportLabel: Record<string, string> = {
  desktop: 'เดสก์ท็อป',
  mobile: 'มือถือ',
};

const categoryLabel: Record<string, string> = {
  'finance-investment': 'การเงินและการลงทุน',
  shopping: 'ช้อปปิ้ง',
};

export function categoryName(category: string | null) {
  if (!category) return null;
  return categoryLabel[category] ?? category.replace(/-/g, ' ');
}

type Flavor = { name: string; nameTh: string | null };

export function flavorTitle(flavor: Flavor) {
  return flavor.nameTh ?? flavor.name;
}

// Buddhist-era date in Bangkok time, the way Thai readers write it.
export function capturedDate(iso: string) {
  return new Date(iso).toLocaleDateString('th-TH', { dateStyle: 'long', timeZone: 'Asia/Bangkok' });
}

// Which slice of the captured page a Screen is, when the page was cut into more than one.
export function sectionLabel({ section, sectionCount }: { section: number; sectionCount: number }) {
  return sectionCount > 1 ? `ส่วนที่ ${section} จาก ${sectionCount} ของหน้า` : null;
}
