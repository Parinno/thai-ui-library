// English wording and formatting for what the library data says. Source page titles stay as published.

export const viewportLabel: Record<string, string> = {
  desktop: 'Desktop',
  mobile: 'Mobile',
};

const categoryLabel: Record<string, string> = {
  'finance-investment': 'Finance and investment',
  shopping: 'Shopping',
};

export function categoryName(category: string | null) {
  if (!category) return null;
  return categoryLabel[category] ?? category.replace(/-/g, ' ');
}

type Flavor = { name: string; nameTh: string | null };

// The English name, in sentence case: "fund NAV prices" → "Fund NAV prices".
export function flavorTitle(flavor: Flavor) {
  const name = flavor.name.replace(/\bcta\b/g, 'CTA'); // "signup cta card" → "Signup CTA card"
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function count(value: number) {
  return value.toLocaleString('en-US');
}

// "1 Screen", "12 Screens"
export function screensLabel(value: number) {
  return `${count(value)} ${value === 1 ? 'Screen' : 'Screens'}`;
}

// "1 Mobile Screen", "12 Desktop Screens"
export function deviceScreensLabel(value: number, device: string) {
  return `${count(value)} ${viewportLabel[device]} ${value === 1 ? 'Screen' : 'Screens'}`;
}

// The capture date in Bangkok time, e.g. 6 November 2026.
export function capturedDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'Asia/Bangkok' });
}

// Which slice of the captured page a Screen is, when the page was cut into more than one.
export function sectionLabel({ section, sectionCount }: { section: number; sectionCount: number }) {
  return sectionCount > 1 ? `Section ${section} of ${sectionCount}` : null;
}

// ", from 1 page", ", from 3 pages": ties a Screen count to the cards, one card per captured page.
export function fromPagesLabel(value: number) {
  return `, from ${count(value)} ${value === 1 ? 'page' : 'pages'}`;
}
