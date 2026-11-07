// Screens are tall slices of a page, and a card only shows part of one. Cropped from the top, a card can
// show a banner or a header instead of the pattern its page type names. These choices were made by eye
// on the published sample (2026-11-07): which Screen stands for each page type, and how far down its
// pattern starts, as a share of the image height. Recheck them when a Screen is captured again.

type Crop = { screen: string; top: number };

// The Screen shown for a page type on /flavors. Types not listed use their first Screen from the top.
export const flavorPreviews: Record<string, Crop> = {
  'about-page': { screen: 'innovestx.co.th__account__mobile__t0', top: 0.08 },
  'app-feature-showcase': { screen: 'dime.co.th__fund__mobile__t4', top: 0 },
  'article-page': { screen: 'krungsriasset.com__fund__mobile__t1', top: 0 },
  'company-history-timeline': { screen: 'ktam.co.th__account__mobile__t1', top: 0 },
  'document-download-list': { screen: 'innovestx.co.th__account__mobile__t5', top: 0 },
  'feature-icon-list': { screen: 'finnomena.com__account__mobile__t1', top: 0.07 },
  'fee-schedule': { screen: 'dime.co.th__fund__mobile__t2', top: 0.28 },
  'fund-category-grid': { screen: 'ktam.co.th__fund__mobile__t0', top: 0.3 },
  'fund-lineup-grid': { screen: 'finnomena.com__account__mobile__t3', top: 0.03 },
  'fund-list': { screen: 'scbam.com__fund__mobile__t1', top: 0 },
  'fund-nav-prices': { screen: 'bblam.co.th__home__mobile__t1', top: 0.19 },
  'home-page': { screen: 'bblam.co.th__home__mobile__t0', top: 0 },
  'legal-disclosure-text': { screen: 'bblam.co.th__fund__mobile__t1', top: 0.08 },
  'market-summary-dashboard': { screen: 'settrade.com__fund__mobile__t0', top: 0.33 },
  'product-category-tiles': { screen: 'innovestx.co.th__home__mobile__t4', top: 0.1 },
  'product-marketing-page': { screen: 'innovestx.co.th__fund__mobile__t0', top: 0.07 },
  'promo-banner': { screen: 'ktam.co.th__home__mobile__t2', top: 0.17 },
  'team-profile-cards': { screen: 'dime.co.th__account__mobile__t3', top: 0 },
};

// Where the pattern starts in Screens whose top shows something else. Unlisted Screens start at the top.
const patternTops: Record<string, number> = {
  ...Object.fromEntries(Object.values(flavorPreviews).map((crop) => [crop.screen, crop.top])),
  'ktam.co.th__home__mobile__t0': 0.22, // award banner above the NAV price cards
  'finnomena.com__account__mobile__t2': 0.36, // promotion above the fund lineup
};

// The CSS object-position that puts `top` at the top of a frame `heightPerWidth` tall, when possible.
export function cropPosition(screenId: string, size: { width: number; height: number }, heightPerWidth: number) {
  const top = patternTops[screenId] ?? 0;
  const shownShare = (size.width * heightPerWidth) / size.height;
  if (top === 0 || shownShare >= 1) return 'center top';
  const percent = Math.min(100, (top / (1 - shownShare)) * 100);
  return `center ${percent.toFixed(1)}%`;
}
