// Run orchestrator (#12 module 12): pick home + up to 2 pages per Product →
// capture each at desktop + mobile → cut into Screens → images to storage, rows to Postgres.
// Stages not built yet: seed, config stubs, change detect, blur, tag, embed.
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { capturePage } from './page-capturer.mjs';
import { cutScreens } from './screen-cutter.mjs';
import { pickPages } from './page-picker.mjs';

const VIEWPORT_ORDER = ['desktop', 'mobile'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// products: [{ domain, homeUrl, source }]
export async function runCapture({ products, store, storage, delayMs = 3000, settleMs = 2500, hostResolverRules }) {
  const runId = await store.startRun({ only: products.map((p) => p.domain) });
  const report = { runId, products: 0, pages: 0, screens: 0, failures: [] };
  const browser = await chromium.launch({
    headless: true,
    args: hostResolverRules ? [`--host-resolver-rules=${hostResolverRules}`] : [],
  });
  try {
    for (const product of products) {
      const productId = await store.upsertProduct(product);
      report.products++;
      let pageUrls = [product.homeUrl];
      try {
        pageUrls = await pickPages(browser, product.homeUrl, { delayMs, settleMs });
        await store.recordProgress(runId, product.domain, 'pick', 'done');
      } catch (error) {
        report.failures.push({ domain: product.domain, url: product.homeUrl, stage: 'pick', error: error.message.split('\n')[0] });
        await store.recordProgress(runId, product.domain, 'pick', 'failed');
      }
      let failed = false;
      for (const url of pageUrls) {
        const pageId = await store.upsertPage(productId, url, 'auto');
        report.pages++;
        for (const viewport of VIEWPORT_ORDER) {
          try {
            const page = await capturePage(browser, url, viewport, { settleMs });
            if (page.status && page.status >= 400) throw new Error(`HTTP ${page.status}`);
            for (const screen of await cutScreens(page)) {
              const imageKey = `screens/${createHash('sha256').update(screen.image).digest('hex')}.jpg`;
              await storage.put(imageKey, screen.image, 'image/jpeg');
              await store.addScreenVersion({
                pageId, viewport, tileIndex: screen.tileIndex, runId, imageKey,
                tileText: screen.text, thaiRatio: screen.thaiRatio,
              });
              report.screens++;
            }
          } catch (error) {
            failed = true;
            report.failures.push({ domain: product.domain, url, viewport, error: error.message.split('\n')[0] });
          }
          await sleep(delayMs);
        }
      }
      await store.recordProgress(runId, product.domain, 'capture', failed ? 'failed' : 'done');
    }
  } finally {
    await browser.close();
    await store.finishRun(runId, report);
  }
  return report;
}
