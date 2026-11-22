// Open one Section in the Screen viewer against the fixture store, check its image and details, and check
// what must stay hidden: unknown ids, a Product with no finished Version, and images of page-chrome Sections.
// See features/screen-viewer.md.
const SECTION = 'example-bank.test__funds__desktop__t0';
const FULL = '8cfb7fb27823dc10280946981efc3d8e2a17339ecf7507a999fb2a9b36ab735c.jpg';
const PUBLIC = 'a7bd5bd116536e8b7b63288ed67f90232117fd806bfbc2d0617014f59d7e9076.jpg';
// The 720 px file of example-bank.test__home__desktop__t0, a page-chrome Section: on disk, never shown.
const CHROME_PUBLIC = 'eb664faacfb3fae518412c37981aa1db82617d42f05e8b5c74811b6d1f1e38e3.jpg';

export default async ({ page, base, step, check, allow }) => {
  // These 404s are the point of the last checks.
  allow(/status of 404/);
  allow(/^404 .*\/screens\/(nope|example-hidden)/);

  await page.goto(`${base}/website/patterns/fund-list`);
  await page.getByRole('list', { name: 'Desktop pages' }).getByRole('link').first().click();
  await page.waitForURL(new RegExp(`/screens/${SECTION}$`));
  check('viewer heading names the pattern', await page.getByRole('heading', { level: 1, name: 'Fund list' }).isVisible());
  const image = page.getByRole('img', { name: 'Fund list Screen from Example Bank, desktop' });
  check('Section image decodes', await image.evaluate((element) => element.decode().then(() => element.naturalWidth > 0, () => false)));
  const about = page.getByRole('complementary', { name: 'About this Screen' });
  const details = await about.textContent();
  check('details name Product, size and capture date', ['Example Bank', 'Desktop', '1 October 2026', '70%'].every((text) => details.includes(text)), details.replace(/\s+/g, ' ').slice(0, 120));
  await step('viewer');

  const full = await page.request.get(`${base}/img/full/${FULL}`);
  check('/img/full serves the shown image', full.status() === 200 && full.headers()['content-type'] === 'image/jpeg', `${full.status()} ${full.headers()['content-type']}`);
  const publicVariant = await page.request.get(`${base}/img/public/${PUBLIC}`);
  check('/img/public serves the 720 px list image of a shown Version', publicVariant.status() === 200, publicVariant.status());
  const chrome = await page.request.get(`${base}/img/public/${CHROME_PUBLIC}`);
  check('/img refuses a page-chrome image that is on disk', chrome.status() === 404, chrome.status());

  await page.getByRole('link', { name: 'Back to Fund list' }).click();
  await page.waitForURL(new RegExp(`/website/patterns/fund-list#s-${SECTION.replace(/\./g, '\\.')}$`));
  check('Back returns to the pattern at this Section', true, page.url());

  const unknown = await page.goto(`${base}/screens/nope`);
  check('unknown Section id is a 404 page', unknown.status() === 404 && (await page.title()).startsWith('Page not found'), `${unknown.status()} ${await page.title()}`);
  await step('unknown-id-404');
  const hidden = await page.goto(`${base}/screens/example-hidden.test__a__desktop__t0`);
  check('a Section with no finished Version is a 404', hidden.status() === 404, hidden.status());
};
