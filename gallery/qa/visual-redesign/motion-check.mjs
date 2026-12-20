// Motion proof against a running gallery: which animations run on card → Screen, filter change and
// zoom, with and without prefers-reduced-motion. Three real recordings (25 fps, 1280×800):
// motion-card-to-screen.webm at normal speed, motion-card-to-screen-slow4x.webm with every animation
// played at a quarter speed for review, and motion-reduced.webm with reduced motion on.
//   node qa/visual-redesign/motion-check.mjs [baseUrl]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://localhost:3140';
const OUT = process.env.QA_OUT ?? path.dirname(fileURLToPath(import.meta.url));
const STEP_MS = 15_000;
const watchdog = setTimeout(() => { console.error('gave up after 180s'); process.exit(2); }, 180_000);
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };

// Records every animation that starts in the next `ms`, by its target and duration.
async function watchAnimations(page, action, ms = 700) {
  await page.evaluate(() => {
    window.__seen = new Map();
    const tick = () => {
      for (const animation of document.getAnimations()) {
        const effect = animation.effect;
        const key = `${effect?.pseudoElement ?? (effect?.target?.closest?.('.stage') ? 'stage-image' : effect?.target?.className) ?? '?'}`;
        window.__seen.set(key, Math.round(effect?.getComputedTiming().duration ?? 0));
      }
      window.__raf = requestAnimationFrame(tick);
    };
    tick();
  });
  await action();
  await page.waitForTimeout(ms);
  return page.evaluate(() => { cancelAnimationFrame(window.__raf); return Object.fromEntries(window.__seen ?? []); }).catch(() => ({}));
}

async function run(browser, reduced, slow = false) {
  const label = reduced ? 'reduced' : slow ? 'slow4x' : 'normal';
  const videoName = reduced ? 'motion-reduced.webm' : slow ? 'motion-card-to-screen-slow4x.webm' : 'motion-card-to-screen.webm';
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 }, reducedMotion: reduced ? 'reduce' : 'no-preference', locale: 'en-US',
    recordVideo: { dir: path.join(OUT, 'video-tmp'), size: { width: 1280, height: 800 } },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_MS);
  if (slow) {
    // Quarter speed for every animation on the page, view transitions included (DevTools protocol).
    const cdp = await context.newCDPSession(page);
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.25 });
  }
  await page.goto(`${BASE}/flavors/fund-list`, { timeout: STEP_MS });
  await page.waitForTimeout(800);

  // Card → Screen page: the card's image is carried into the stage.
  const card = page.locator('.screen-grid-mobile .screen-card').first();
  const open = await watchAnimations(page, async () => { await Promise.all([page.waitForURL(/\/screens\//), card.click()]); });
  const morph = Object.entries(open).filter(([key]) => key.includes('view-transition-group(screen-'));
  if (reduced) check(`${label}: card → Screen runs no animation`, Object.values(open).every((duration) => duration === 0), JSON.stringify(open));
  else check(`${label}: card → Screen morphs the image (≤ 300 ms)`, morph.length === 1 && morph[0][1] > 0 && morph[0][1] <= 300, JSON.stringify(morph));
  await page.waitForTimeout(600);

  // Fit ↔ full size: the image grows inside the stage, which clips it. While it moves, the toolbar
  // and the facts beside it stay uncovered (what is drawn at their centres is still them).
  await page.evaluate(() => {
    window.__covered = [];
    const targets = [document.querySelector('.viewer-tools-end .button:last-child'), document.querySelector('.facts dd')];
    const sample = () => {
      for (const target of targets) {
        const r = target.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (hit && !target.contains(hit) && !hit.contains(target)) window.__covered.push(`${hit.tagName}.${hit.className} over ${target.textContent.trim()} at ${Math.round(r.top)}`);
      }
      if (document.getAnimations().length) window.__coverRaf = requestAnimationFrame(sample);
    };
    window.__startCover = () => { window.__coverRaf = requestAnimationFrame(sample); };
  });
  const zoom = await watchAnimations(page, async () => {
    await page.getByRole('button', { name: 'View full size' }).click();
    await page.evaluate(() => window.__startCover());
  });
  const covered = await page.evaluate(() => window.__covered);
  const zoomPageMorph = Object.keys(zoom).filter((key) => key.includes('view-transition'));
  if (reduced) check(`${label}: zoom runs no animation`, Object.values(zoom).every((duration) => duration === 0), JSON.stringify(zoom));
  else {
    check(`${label}: zoom grows the image inside the stage (≤ 300 ms, no page-level overlay)`, zoom['stage-image'] > 0 && zoom['stage-image'] <= 300 && zoomPageMorph.length === 0, JSON.stringify(zoom));
    check(`${label}: zoom never covers the toolbar or the facts`, covered.length === 0, covered.slice(0, 3).join(', '));
  }
  // Focus ring shows at once: no transition on outline anywhere it is drawn.
  const ring = await page.evaluate(() => { const style = getComputedStyle(document.activeElement); return { property: style.transitionProperty, duration: style.transitionDuration }; });
  const ringAnimated = /outline|all/.test(ring.property) && ring.duration.split(',').some((value) => parseFloat(value) > 0);
  check(`${label}: focus ring is not animated`, !ringAnimated, JSON.stringify(ring));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // Back to the list: the image returns to its card.
  const back = await watchAnimations(page, async () => { await Promise.all([page.waitForURL(/\/flavors\/fund-list/), page.locator('.back-link').click()]); });
  const backMorph = Object.entries(back).filter(([key]) => key.includes('view-transition-group(screen-'));
  if (reduced) check(`${label}: back runs no animation`, Object.values(back).every((duration) => duration === 0), JSON.stringify(back));
  else check(`${label}: back morphs the image to its card`, backMorph.length === 1, JSON.stringify(backMorph));
  await page.waitForTimeout(600);

  // Filter change (a product, within the Mobile list): kept cards move, others fade (short).
  await page.locator('.filter-menu summary').click();
  const filter = await watchAnimations(page, async () => {
    await Promise.all([page.waitForURL(/product=/), page.locator('.filter-group[aria-label="Product"] .filter-option').nth(1).click()]);
  });
  const longest = Math.max(0, ...Object.values(filter));
  if (reduced) check(`${label}: filter change runs no animation`, longest === 0, JSON.stringify(filter));
  else check(`${label}: filter change animates cards, all ≤ 300 ms`, Object.keys(filter).some((key) => key.includes('screen-')) && longest <= 300, JSON.stringify(filter));
  await page.waitForTimeout(600);

  // Button press feedback is a transform; under reduced motion it has no transition.
  const buttonTransition = await page.locator('.filter-option').first().evaluate(() => getComputedStyle(document.querySelector('.button') ?? document.body).transitionDuration);
  if (reduced) check(`${label}: no transitions anywhere (sampled button)`, /^0s/.test(buttonTransition), buttonTransition);

  const video = page.video();
  await context.close();
  if (video) {
    const target = path.join(OUT, videoName);
    await video.saveAs(target);
    fs.rmSync(path.join(OUT, 'video-tmp'), { recursive: true, force: true });
    console.log(`recording: ${target}`);
  }
}

const browser = await chromium.launch();
try {
  await run(browser, false);
  await run(browser, true);
  await run(browser, false, true);
} catch (error) {
  check('motion run finished', false, error.message.split('\n')[0]);
} finally {
  await browser.close();
  clearTimeout(watchdog);
  fs.writeFileSync(path.join(OUT, 'motion-results.json'), JSON.stringify(results, null, 2));
  const passed = results.filter((result) => result.ok).length;
  console.log(`\n${passed}/${results.length} motion checks passed`);
  process.exit(passed === results.length ? 0 : 1);
}
