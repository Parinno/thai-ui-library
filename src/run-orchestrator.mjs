// Run orchestrator (#12 module 12), walking skeleton: home page of each Product →
// capture at desktop + mobile → cut into Screens → images to storage, rows to Postgres.
// A tile becomes a new Screen Version only when the change detector says it changed;
// otherwise the Screen's latest Version is marked seen.
// Stages not built yet: seed, config stubs, page picking, blur, tag, embed.
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { capturePage } from './page-capturer.mjs';
import { cutScreens } from './screen-cutter.mjs';
import { perceptualHash, hasChanged } from './change-detector.mjs';

const VIEWPORT_ORDER = ['desktop', 'mobile'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// products: [{ domain, homeUrl, source }]
export async function runCapture({ products, store, storage, delayMs = 3000, settleMs = 2500, hostResolverRules }) {
  const runId = await store.startRun({ only: products.map((p) => p.domain) });
  const report = { runId, products: 0, pages: 0, screens: 0, newVersions: 0, unchanged: 0, failures: [] };
  const browser = await chromium.launch({
    headless: true,
    args: hostResolverRules ? [`--host-resolver-rules=${hostResolverRules}`] : [],
  });
  try {
    for (const product of products) {
      const productId = await store.upsertProduct(product);
      const pageId = await store.upsertPage(productId, product.homeUrl, 'auto');
      report.products++;
      report.pages++;
      let failed = false;
      for (const viewport of VIEWPORT_ORDER) {
        try {
          const page = await capturePage(browser, product.homeUrl, viewport, { settleMs });
          if (page.status && page.status >= 400) throw new Error(`HTTP ${page.status}`);
          for (const screen of await cutScreens(page)) {
            report.screens++;
            const screenId = await store.upsertScreen(pageId, viewport, screen.tileIndex);
            const latest = await store.latestScreenVersion(screenId);
            const hash = await perceptualHash(screen.image);
            if (latest && !hasChanged(latest.perceptualHash, hash)) {
              await store.markScreenVersionSeen(latest.id);
              report.unchanged++;
              continue;
            }
            const imageKey = `screens/${createHash('sha256').update(screen.image).digest('hex')}.jpg`;
            await storage.put(imageKey, screen.image, 'image/jpeg');
            await store.addScreenVersion({
              screenId, runId, imageKey, perceptualHash: hash,
              tileText: screen.text, thaiRatio: screen.thaiRatio,
            });
            report.newVersions++;
          }
        } catch (error) {
          failed = true;
          report.failures.push({ domain: product.domain, url: product.homeUrl, viewport, error: error.message.split('\n')[0] });
        }
        await sleep(delayMs);
      }
      await store.recordProgress(runId, product.domain, 'capture', failed ? 'failed' : 'done');
    }
  } finally {
    await browser.close();
    await store.finishRun(runId, report);
  }
  return report;
}
