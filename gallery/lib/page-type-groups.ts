// Page types gathered by the job a designer comes for, so the index can be skimmed by task.
// Presentation only: the groups are read from the page-type ids the library already has; the
// library's labels are not changed. A page type not listed here lands in "Other page types", so a
// new label never disappears from the index. Capture problems keep their own section.
export type PageTypeGroup = { id: string; title: string; members: string[] };

export const PAGE_TYPE_GROUPS: PageTypeGroup[] = [
  {
    id: 'whole-pages',
    title: 'Whole pages',
    members: ['home-page', 'about-page', 'article-page', 'product-marketing-page'],
  },
  {
    id: 'funds-and-markets',
    title: 'Funds and markets',
    members: [
      'fund-list', 'fund-lineup-grid', 'fund-category-grid', 'fund-nav-prices', 'performance-returns-table',
      'fee-schedule', 'savings-product-list', 'market-summary-dashboard', 'market-stats-and-partner-links',
      'stock-ranking-list', 'stock-screening-cards',
    ],
  },
  {
    id: 'news-and-media',
    title: 'News and media',
    members: ['news-list', 'event-list', 'video-list', 'fund-talk-list', 'content-cards-carousel', 'awards-and-news-cards'],
  },
  {
    id: 'banners-and-promotions',
    title: 'Banners and promotions',
    members: [
      'promo-banner', 'app-promo-hero', 'app-feature-showcase', 'feature-icon-list', 'product-cards',
      'membership-card-promo', 'signup-cta-card', 'testimonial-slider', 'royal-memorial-banner',
    ],
  },
  {
    id: 'menus-and-guides',
    title: 'Menus and guides',
    members: ['quick-menu-icon-grid', 'online-services-menu', 'product-category-tiles', 'how-to-steps'],
  },
  {
    id: 'company-and-documents',
    title: 'Company and documents',
    members: ['company-history-timeline', 'team-profile-cards', 'legal-disclosure-text', 'document-download-list'],
  },
];

export const OTHER_GROUP = { id: 'other', title: 'Other page types' };

const groupOf = new Map(PAGE_TYPE_GROUPS.flatMap((group) => group.members.map((id) => [id, group.id] as const)));

export function pageTypeGroupId(flavorId: string) {
  return groupOf.get(flavorId) ?? OTHER_GROUP.id;
}

// The groups in their fixed order, each with its page types in the order given (most Screens first,
// as the caller sorted them). Groups with nothing in them are left out.
export function groupPageTypes<T extends { id: string }>(flavors: T[]) {
  const groups = [...PAGE_TYPE_GROUPS, OTHER_GROUP].map((group) => ({
    id: group.id,
    title: group.title,
    flavors: flavors.filter((flavor) => pageTypeGroupId(flavor.id) === group.id),
  }));
  return groups.filter((group) => group.flavors.length > 0);
}
