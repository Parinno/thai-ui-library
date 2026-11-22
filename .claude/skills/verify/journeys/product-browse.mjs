// Browse Website Products against the fixture store: filter by category, open a Product, switch Screen size,
// open a Section. See features/product-browse.md.
export default async ({ page, base, step, check }) => {
  await page.goto(`${base}/`);
  const landed = new URL(page.url());
  check('/ lands on Website with no filter', landed.pathname === '/website' && !landed.search, page.url());
  check('Website heading', await page.getByRole('heading', { level: 1, name: 'Website' }).isVisible());
  check('fixture shows 2 Products', (await page.locator('main').textContent()).includes('2 Products'));
  await step('products');

  await page.getByRole('group', { name: 'Category' }).getByRole('link', { name: /^Shopping/ }).click();
  await page.waitForURL(/category=shopping/);
  // The URL changes before the list re-renders: wait for the other Product to leave.
  await page.getByRole('main').getByRole('link', { name: /^Example Bank/ }).waitFor({ state: 'detached' });
  // Product links are the only links in main that carry a domain (fixture domains end in .test).
  const products = page.getByRole('main').getByRole('link').filter({ hasText: /\.test/ });
  const names = await products.allTextContents();
  check('Shopping filter keeps only Example Shop', names.length === 1 && names[0].includes('Example Shop'), names.join(' | '));
  await step('category-shopping');

  await page.getByRole('group', { name: 'Category' }).getByRole('link', { name: /^All/ }).click();
  await page.waitForURL((url) => url.pathname === '/website' && !url.search);
  await page.getByRole('link', { name: /^Example Bank/ }).click();
  await page.waitForURL(/\/website\/example-bank\.test\/\d{4}-\d{2}$/);
  check('Product opens at its latest month', /\/2026-11$/.test(page.url()), page.url());
  check('Product heading', await page.getByRole('heading', { level: 1, name: 'Example Bank' }).isVisible());
  check('Desktop is the checked Screen size', (await page.getByRole('radio', { name: 'Desktop' }).getAttribute('aria-checked')) === 'true');
  await step('product-desktop');

  await page.getByRole('radio', { name: 'Mobile' }).click();
  await page.waitForURL(/device=mobile/);
  check('Mobile is checked after the switch', (await page.getByRole('radio', { name: 'Mobile' }).getAttribute('aria-checked')) === 'true');
  const sectionHref = await page.getByRole('link', { name: 'Section 1 of 1' }).getAttribute('href');
  check('Section link carries the Mobile mode', sectionHref.includes('__mobile__') && sectionHref.includes('device=mobile'), sectionHref);
  await step('product-mobile');

  await page.getByRole('link', { name: 'Section 1 of 1' }).click();
  await page.waitForURL(/\/screens\/example-bank\.test__funds__mobile__t0/);
  const image = page.getByRole('img', { name: /Fund list Screen from Example Bank, mobile/ });
  await image.waitFor();
  check('the mobile Section image decodes', await image.evaluate((element) => element.decode().then(() => element.naturalWidth > 0, () => false)));
  await step('section');
};
