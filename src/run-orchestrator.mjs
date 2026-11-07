// Run orchestrator (#12 module 12). Runs each stage over every Product in turn and records
// per-Product stage progress in the Run table, so a killed run resumes where it stopped.
// Stages built so far: seed (Product + home Page rows) → capture (pick home + up to 2 pages,
// capture each at desktop + mobile, cut into Screens, images to storage, rows to Postgres). Cutting stays inside capture until
// raw page captures are stored between stages.
// A tile becomes a new Screen Version only when the change detector says it changed;
// otherwise the Screen's latest Version is marked seen.
// Polite: one page at a time (so never two on one host), a pause between pages, one retry
// for a blocked or failed page-width. A failing Website never stops the run.
// Each Website's site config (YAML, #16) can skip it, move its start page, replace the picked pages
// and tune consent, fixed elements and scrolling.
// Not built yet: blur, tag, review, embed, publish.
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { capturePage } from './page-capturer.mjs';
import { cutScreens } from './screen-cutter.mjs';
import { perceptualHash, hasChanged } from './change-detector.mjs';
import { pickPages } from './page-picker.mjs';
import { loadSiteConfig, SiteConfigError } from './site-config.mjs';

export const STAGES = ['seed', 'capture'];
const VIEWPORT_ORDER = ['desktop', 'mobile'];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Captures one page-width, retrying once if it comes back blocked or fails.
// returns the captured page, or { outcome: 'blocked' | 'error', reasons } with nothing to store
async function captureWithRetry(browser, url, viewport, { delayMs, settleMs, overrides }) {
  let result;
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (attempt > 1) await sleep(delayMs);
    try {
      result = await capturePage(browser, url, viewport, { settleMs, overrides });
    } catch (error) {
      result = { outcome: 'error', reasons: [error.message.split('\n')[0]] };
    }
    if (result.outcome === 'ok' || result.outcome === 'degraded') break;
  }
  return result;
}

// A stage is settled for a Product once it is done, failed or skipped; either way this run won't retry it.
const isSettled = (progress, domain, stage) => ['done', 'failed', 'skipped'].includes(progress[domain]?.[stage]);
const earlierStagesDone = (progress, domain, stage) =>
  STAGES.slice(0, STAGES.indexOf(stage)).every((earlier) => progress[domain]?.[earlier] === 'done');

// products: [{ domain, homeUrl, source }]
// siteConfigDir: folder of per-site YAML files (src/site-config.mjs)
// only:     the --only domain list, or null for the whole seed. A run resumes the latest
//           unfinished run with the same `only`, otherwise it starts a new one.
// stage:    run just this stage (the run stays open), or null for every stage (closes the run).
export async function runPipeline({ products, only = null, stage = null, store, storage, siteConfigDir, delayMs = 3000, settleMs = 2500, hostResolverRules }) {
  if (stage && !STAGES.includes(stage)) throw new Error(`unknown stage: ${stage}`);
  const run = await store.resumeOrStartRun({ only });
  const report = { products: 0, pages: 0, skipped: [], screens: 0, newVersions: 0, unchanged: 0, outcomes: { ok: 0, degraded: 0, blocked: 0, error: 0 }, problems: [], ...run.report, runId: run.id, resumed: run.resumed };
  const progress = run.progress;
  let browser;
  const stageContext = {
    runId: run.id, store, storage, siteConfigDir, report, delayMs, settleMs,
    browser: async () => {
      browser ??= await chromium.launch({
        headless: true,
        args: hostResolverRules ? [`--host-resolver-rules=${hostResolverRules}`] : [],
      });
      return browser;
    },
  };
  try {
    for (const stageName of stage ? [stage] : STAGES) {
      for (const product of products) {
        if (isSettled(progress, product.domain, stageName)) continue;
        if (!earlierStagesDone(progress, product.domain, stageName)) continue;
        const state = await STAGE_STEPS[stageName](product, stageContext);
        await store.recordProgress(run.id, product.domain, stageName, state);
        progress[product.domain] = { ...progress[product.domain], [stageName]: state };
        await store.saveReport(run.id, report);
      }
    }
    if (!stage) await store.finishRun(run.id, report);
  } finally {
    await browser?.close();
    await store.releaseRun(run.id);
  }
  return report;
}

// The start page (home, or the config's startUrl). The page picker's picks and the config's extraUrls come after it.
const startPageOf = (product, config) =>
  config.startUrl ? { url: config.startUrl, pickedBy: 'config' } : { url: product.homeUrl, pickedBy: 'auto' };

// The start page, then the config's extraUrls, which replace the page picker's picks.
async function pagesToCapture(product, config, { browser, delayMs, settleMs, report }) {
  const start = startPageOf(product, config);
  if (config.extraUrls) return [start, ...config.extraUrls.map((url) => ({ url, pickedBy: 'config' }))];
  // A picker failure is reported and the Product falls back to its start page only.
  try {
    const urls = await pickPages(await browser(), start.url, { delayMs, settleMs });
    return [start, ...urls.slice(1).map((url) => ({ url, pickedBy: 'auto' }))];
  } catch (error) {
    report.problems.push({ domain: product.domain, url: start.url, stage: 'pick', outcome: 'error', reasons: [error.message.split('\n')[0]] });
    return [start];
  }
}

const STAGE_STEPS = {
  async seed(product, { store, siteConfigDir, report }) {
    let config;
    try {
      ({ config } = loadSiteConfig(siteConfigDir, product.domain));
    } catch (error) {
      if (!(error instanceof SiteConfigError)) throw error;
      report.problems.push({ domain: product.domain, stage: 'config', file: error.file, outcome: 'error', reasons: [error.message] });
      return 'failed';
    }
    if (config.skip) {
      report.skipped.push({ domain: product.domain, reason: 'skip: true in site config' });
      return 'skipped';
    }
    const productId = await store.upsertProduct(product);
    const start = startPageOf(product, config);
    await store.upsertPage(productId, start.url, start.pickedBy);
    report.products++;
    report.pages++;
    return 'done';
  },

  async capture(product, { runId, store, storage, siteConfigDir, report, delayMs, settleMs, browser }) {
    // Upserts return the ids the seed stage wrote.
    const productId = await store.upsertProduct(product);
    const { config } = loadSiteConfig(siteConfigDir, product.domain);
    const pages = await pagesToCapture(product, config, { browser, delayMs, settleMs, report });
    let failed = false;
    for (const [index, { url, pickedBy }] of pages.entries()) {
      const pageId = await store.upsertPage(productId, url, pickedBy);
      if (index > 0) report.pages++;
      // A run killed mid-capture left some of this Page's Versions behind; start the Page clean.
      // The saved report never counted them: it is saved only after a Product's stage settles.
      await store.deleteRunVersions(runId, pageId);
      for (const viewport of VIEWPORT_ORDER) {
        let page = await captureWithRetry(await browser(), url, viewport, { delayMs, settleMs, overrides: config });
        try {
          if (page.image) {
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
          }
        } catch (error) {
          page = { outcome: 'error', reasons: [error.message.split('\n')[0]] };
        }
        report.outcomes[page.outcome]++;
        if (page.outcome !== 'ok') {
          report.problems.push({ domain: product.domain, url, viewport, outcome: page.outcome, reasons: page.reasons });
        }
        if (page.outcome === 'blocked' || page.outcome === 'error') failed = true;
        await sleep(delayMs);
      }
    }
    return failed ? 'failed' : 'done';
  },
};
