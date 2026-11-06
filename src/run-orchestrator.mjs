// Run orchestrator (#12 module 12), walking skeleton: home page of each Product →
// capture at desktop + mobile → cut into Screens → images to storage, rows to Postgres.
// Polite: one page at a time (so never two on one host), a pause between pages, one retry
// for a blocked or failed page-width. A failing Website never stops the run.
// Stages not built yet: seed, config stubs, page picking, change detect, blur, tag, embed.
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { capturePage } from './page-capturer.mjs';
import { cutScreens } from './screen-cutter.mjs';

const VIEWPORT_ORDER = ['desktop', 'mobile'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Captures one page-width, retrying once if it comes back blocked or fails.
// returns the captured page, or { outcome: 'blocked' | 'error', reasons } with nothing to store
async function captureWithRetry(browser, url, viewport, { delayMs, settleMs }) {
  let result;
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (attempt > 1) await sleep(delayMs);
    try {
      result = await capturePage(browser, url, viewport, { settleMs });
    } catch (error) {
      result = { outcome: 'error', reasons: [error.message.split('\n')[0]] };
    }
    if (result.outcome === 'ok' || result.outcome === 'degraded') break;
  }
  return result;
}

// products: [{ domain, homeUrl, source }]
// returns the run report: counts, page-width outcomes, and every page-width that was not ok with its reasons
export async function runCapture({ products, store, storage, delayMs = 3000, settleMs = 2500, hostResolverRules }) {
  const runId = await store.startRun({ only: products.map((p) => p.domain) });
  const report = {
    runId, products: 0, pages: 0, screens: 0,
    outcomes: { ok: 0, degraded: 0, blocked: 0, error: 0 },
    problems: [],
  };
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
        let page = await captureWithRetry(browser, product.homeUrl, viewport, { delayMs, settleMs });
        try {
          if (page.image) {
            for (const screen of await cutScreens(page)) {
              const imageKey = `screens/${createHash('sha256').update(screen.image).digest('hex')}.jpg`;
              await storage.put(imageKey, screen.image, 'image/jpeg');
              await store.addScreenVersion({
                pageId, viewport, tileIndex: screen.tileIndex, runId, imageKey,
                tileText: screen.text, thaiRatio: screen.thaiRatio,
              });
              report.screens++;
            }
          }
        } catch (error) {
          page = { outcome: 'error', reasons: [error.message.split('\n')[0]] };
        }
        report.outcomes[page.outcome]++;
        if (page.outcome !== 'ok') {
          report.problems.push({ domain: product.domain, url: product.homeUrl, viewport, outcome: page.outcome, reasons: page.reasons });
        }
        if (page.outcome === 'blocked' || page.outcome === 'error') failed = true;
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
