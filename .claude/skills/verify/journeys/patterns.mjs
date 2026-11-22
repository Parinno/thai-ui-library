// Find a pattern against the fixture store: the live search on the patterns index, a pattern page, and the
// header search from a page outside any Kind. See features/patterns.md.
export default async ({ page, base, step, check }) => {
  await page.goto(`${base}/website/patterns`);
  check('patterns index heading', await page.getByRole('heading', { level: 1, name: 'Patterns' }).isVisible());
  check('fixture has 2 patterns', (await page.locator('main').textContent()).includes('2 patterns'));
  await step('patterns-index');

  const search = page.getByRole('main').getByRole('searchbox', { name: 'Find a pattern' });
  await search.fill('fund');
  await page.waitForURL(/[?&]q=fund/);
  check('live search narrows to 1 of 2', (await page.locator('main').textContent()).includes('1 of 2 patterns'));
  check('Fund list is the match', await page.getByRole('link', { name: /^Fund list/ }).isVisible());
  check('Checkout is filtered out', (await page.getByRole('link', { name: /^Checkout/ }).count()) === 0);
  await step('live-search-fund');

  await page.getByRole('button', { name: 'Clear' }).click();
  await page.waitForURL((url) => !url.searchParams.has('q'));
  check('Clear brings back every pattern', (await page.locator('main').textContent()).includes('2 patterns'));

  await page.getByRole('link', { name: /^Fund list/ }).click();
  await page.waitForURL(/\/website\/patterns\/fund-list$/);
  check('pattern page heading', await page.getByRole('heading', { level: 1, name: 'Fund list' }).isVisible());
  const sectionLink = page.getByRole('list', { name: 'Desktop pages' }).getByRole('link').first();
  check('pattern page links its Section', (await sectionLink.getAttribute('href')) === '/screens/example-bank.test__funds__desktop__t0');
  await step('pattern-fund-list');

  await page.goto(`${base}/about`);
  const headerSearch = page.getByRole('banner').getByRole('searchbox', { name: 'Find a pattern' });
  await headerSearch.fill('checkout');
  await headerSearch.press('Enter');
  await page.waitForURL(/\/website\/patterns\?q=checkout/);
  check('header search lands on Website patterns', true, page.url());
  check('header search finds Checkout', await page.getByRole('link', { name: /^Checkout/ }).isVisible());
  await step('header-search-checkout');
};
