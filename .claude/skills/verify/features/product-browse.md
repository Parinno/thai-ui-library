# Product browse

A visitor opens the gallery, sees the Website Products, narrows them by category, opens one Product at its latest capture month, switches between Desktop and Mobile Screens, and opens a Section from a page.

## Sub-features

- `browse-landing` sends `/` to `/website` with no filter.
- `browse-category` narrows the Products list with `?category=<id>`. `All` clears it.
- `browse-kinds` switches Product Kind with the `Product kinds` tabs. Web App and Mobile App show an empty state.
- `browse-product` opens a Product at `/website/<domain>/<YYYY-MM>`, the latest month.
- `browse-device` switches Screen size with the `Screen size` radios. The mode is kept in every link (`?device=mobile`).
- `browse-section` opens a Section from the page's `Section N of M` list.

## How to get to it (user POV)

- Visit `/`, or choose the `Thai UI Library` brand link or the `Website` tab.
- Choose a link in the `Category` group.
- Choose a Product link (its name includes the domain).
- On a Product page, choose `Desktop` or `Mobile` in `Screen size`, or use the arrow keys inside the radiogroup.

## Driving it with run-journey.mjs

Preconditions:

- Gallery healthy on the fixture store (doctor exits 0).

Run `node .claude/skills/verify/scripts/run-journey.mjs .claude/skills/verify/journeys/product-browse.mjs`. It covers:

- **Landing.** `page.goto(base + '/')`. The URL is `/website` with no query. The `Website` h1 shows, with `2 Products`.
- **Category.** Click `getByRole('group', { name: 'Category' }).getByRole('link', { name: /^Shopping/ })`. The URL has `category=shopping`. The only Product link left is `Example Shop`.
- **Open a Product.** Click `All`, then the `Example Bank` link. The URL is `/website/example-bank.test/2026-11` and the h1 is `Example Bank`. `Desktop` has `aria-checked="true"`.
- **Switch to Mobile.** Click radio `Mobile`. The URL gains `device=mobile` and `Mobile` is checked. The `Section 1 of 1` link points at `example-bank.test__funds__mobile__t0` and carries `device=mobile`.
- **Open the Section.** Click `Section 1 of 1`. The viewer image `Fund list Screen from Example Bank, mobile` decodes with `naturalWidth > 0`.

`browse-kinds` is not in the journey. Check it by clicking `Web App` in `navigation "Product kinds"`: the URL is `/web-app` and the page says `No Web App Products yet`.

## Gotchas

- Known failure (2026-11-22): `/` redirects to `/website?category=desktop`. `gallery/app/page.tsx` passes the device mode as `kindHref`'s second argument, which is the category. The list still shows every Product because an unknown category matches nothing to filter out, so only the URL check catches it. The journey's `browse-landing` check fails until this is fixed.
- The fixture holds 4 Products, but Website lists 2. `example-hidden.test` has no `done` Version. `example-gov.test` has only a Mobile Section, and the Products list counts Desktop Screens only: it uses the default device and ignores `?device`. The device switch lives on the Product page.
- The URL changes before the list re-renders. After `waitForURL`, wait for the Product that should leave to detach before counting links.
- A Product link's `textContent` runs name, domain and category together (`Example Shopexample-shop.testShopping`). Match the domain without a `\b` after it.
- Visiting `/website/<domain>` redirects to the latest month. Assert on the final URL, not the one you visited.
