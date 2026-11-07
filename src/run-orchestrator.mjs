// Run orchestrator (#12 module 12), walking skeleton: home page of each Product →
// capture at desktop + mobile → cut into Screens → images to storage, rows to Postgres.
// Stages not built yet: seed, page picking, change detect, blur, tag, embed.
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { capturePage } from './page-capturer.mjs';
import { cutScreens } from './screen-cutter.mjs';
import { loadSiteConfig, SiteConfigError } from './site-config.mjs';

const VIEWPORT_ORDER = ['desktop', 'mobile'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The start page (home, or the config's startUrl), then the extra pages.
// The config's extraUrls replace the page picker's picks; picked-by `config` marks a Page an operator chose.
function pagesToCapture(product, config) {
  const start = config.startUrl ? { url: config.startUrl, pickedBy: 'config' } : { url: product.homeUrl, pickedBy: 'auto' };
  const extras = config.extraUrls ? config.extraUrls.map((url) => ({ url, pickedBy: 'config' })) : [];
  return [start, ...extras];
}

// products: [{ domain, homeUrl, source }]
// siteConfigDir: folder of per-site YAML files (src/site-config.mjs)
export async function runCapture({ products, store, storage, siteConfigDir, delayMs = 3000, settleMs = 2500, hostResolverRules }) {
  const runId = await store.startRun({ only: products.map((p) => p.domain) });
  const report = { runId, products: 0, pages: 0, screens: 0, failures: [], skipped: [], degraded: [] };
  const browser = await chromium.launch({
    headless: true,
    args: hostResolverRules ? [`--host-resolver-rules=${hostResolverRules}`] : [],
  });
  try {
    for (const product of products) {
      let config;
      try {
        ({ config } = loadSiteConfig(siteConfigDir, product.domain));
      } catch (error) {
        if (!(error instanceof SiteConfigError)) throw error;
        report.failures.push({ domain: product.domain, stage: 'config', file: error.file, error: error.message });
        await store.recordProgress(runId, product.domain, 'config', 'failed');
        continue;
      }
      if (config.skip) {
        report.skipped.push({ domain: product.domain, reason: 'skip: true in site config' });
        await store.recordProgress(runId, product.domain, 'capture', 'skipped');
        continue;
      }
      const productId = await store.upsertProduct(product);
      report.products++;
      let failed = false;
      let degraded = false;
      for (const { url, pickedBy } of pagesToCapture(product, config)) {
        const pageId = await store.upsertPage(productId, url, pickedBy);
        report.pages++;
        for (const viewport of VIEWPORT_ORDER) {
          try {
            const page = await capturePage(browser, url, viewport, { settleMs, overrides: config });
            if (page.status && page.status >= 400) throw new Error(`HTTP ${page.status}`);
            for (const reason of page.degraded) {
              degraded = true;
              report.degraded.push({ domain: product.domain, url, viewport, reason });
            }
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
      await store.recordProgress(runId, product.domain, 'capture', failed ? 'failed' : degraded ? 'degraded' : 'done');
    }
  } finally {
    await browser.close();
    await store.finishRun(runId, report);
  }
  return report;
}
