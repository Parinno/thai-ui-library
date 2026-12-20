// English wording and formatting for what the library data says. Product and page names come from the query
// service (data/names/); a source page title, shown in a Section's details, stays as published.

// The size a Website Screen was captured at. The Mobile App Product Kind lives in the rail, a different
// place, so Website's own "Mobile" size does not clash with it.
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

// "1 Screen", "12 Screens" (the Screens of a Flow)
export function screensLabel(value: number) {
  return `${count(value)} ${value === 1 ? 'Screen' : 'Screens'}`;
}

// "1 Section", "12 Sections" (a Section is one slice of a Screen)
export function sectionsLabel(value: number) {
  return `${count(value)} ${value === 1 ? 'Section' : 'Sections'}`;
}

// "1 page", "3 pages"
export function pagesLabel(value: number) {
  return `${count(value)} ${value === 1 ? 'page' : 'pages'}`;
}

// "1 Mobile Section", "12 Desktop Sections"
export function deviceSectionsLabel(value: number, device: string) {
  return `${count(value)} ${viewportLabel[device]} ${value === 1 ? 'Section' : 'Sections'}`;
}

// Only a Website has two sizes, so only a Website's Sections are counted by size.
// "12 Desktop Sections" on a Website, "12 Sections" on a Web App or Mobile App.
export function kindSectionsLabel(kind: string, value: number, device: string) {
  return kind === 'website' ? deviceSectionsLabel(value, device) : sectionsLabel(value);
}

// "Desktop " for a Website, nothing for the other kinds: goes before "Screens" in a sentence.
export function widthWord(kind: string, device: string) {
  return kind === 'website' ? `${viewportLabel[device]} ` : '';
}

// The capture date in Bangkok time, e.g. 6 November 2026.
export function capturedDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'Asia/Bangkok' });
}

// Which slice of the captured page a Screen is, when the page was cut into more than one.
export function sectionLabel({ section, sectionCount }: { section: number; sectionCount: number }) {
  return sectionCount > 1 ? `Section ${section} of ${sectionCount}` : null;
}

// ", from 1 page", ", from 3 pages": ties a Section count to the cards, one card per captured page.
export function fromPagesLabel(value: number) {
  return `, from ${count(value)} ${value === 1 ? 'page' : 'pages'}`;
}

// "November 2026" for a capture month such as "2026-11".
export function monthName(month: string) {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// "1 Flow", "3 Flows"
export function flowsLabel(value: number) {
  return `${count(value)} ${value === 1 ? 'Flow' : 'Flows'}`;
}
