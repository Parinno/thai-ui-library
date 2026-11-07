// Page types the classifier gave to captures that did not get the product's own page: a page that had
// not drawn yet. They stay in the library as captured, but are not featured, and their Screens say what
// they are. A firewall's block page is not served at all (the query service refuses it).
const captureProblemFlavors = new Set(['blank-page']);

export function isCaptureProblem(flavorId: string) {
  return captureProblemFlavors.has(flavorId);
}

// Screens that are real captures but show little of the page's own design: a popup or modal over
// the content, a mostly empty tile, or face blur over most of it. Checked by eye on 2026-11-07.
const notFeatured = new Set([
  'set.or.th__account__mobile__t0', // chat and promo popup over the content
  'bblam.co.th__fund__mobile__t1', // terms modal
  'dime.co.th__account__mobile__t2', // about half the tile is face blur
  'scbam.com__fund__desktop__t0', // blur boxes over the search and filters
  'set.or.th__fund__desktop__t0', // mostly empty
]);

export function isFeaturable(screenId: string) {
  return !notFeatured.has(screenId);
}
