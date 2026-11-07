// Run orchestrator (#12 module 12). Runs each stage over every Product in turn and records
// per-Product stage progress in the Run table, so a killed run resumes where it stopped.
// Stages built so far: seed (Product + home Page rows) → capture (pick home + up to 2 pages,
// capture each at desktop + mobile, cut into Screens, images to storage, rows to Postgres). Cutting stays inside capture until
// raw page captures are stored between stages.
// A tile becomes a new Screen Version only when the change detector says it changed;
// otherwise the Screen's latest Version is marked seen.
// Polite: one page at a time (so never two on one host), a pause between pages, one retry
// for a blocked or failed page-width. A failing Website never stops the run.
// Not built yet: config stubs, blur, tag, review, embed, publish.
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { capturePage } from './page-capturer.mjs';
import { cutScreens } from './screen-cutter.mjs';
import { perceptualHash, hasChanged } from './change-detector.mjs';
import { pickPages } from './page-picker.mjs';

export const STAGES = ['seed', 'capture'];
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

// A stage is settled for a Product once it is done or failed; either way this run won't retry it.
const isSettled = (progress, domain, stage) => ['done', 'failed'].includes(progress[domain]?.[stage]);
const earlierStagesDone = (progress, domain, stage) =>
  STAGES.slice(0, STAGES.indexOf(stage)).every((earlier) => progress[domain]?.[earlier] === 'done');

// products: [{ domain, homeUrl, source }]
// only:     the --only domain list, or null for the whole seed. A run resumes the latest
//           unfinished run with the same `only`, otherwise it starts a new one.
// stage:    run just this stage (the run stays open), or null for every stage (closes the run).
export async function runPipeline({ products, only = null, stage = null, store, storage, delayMs = 3000, settleMs = 2500, hostResolverRules }) {
  if (stage && !STAGES.includes(stage)) throw new Error(`unknown stage: ${stage}`);
  const run = await store.resumeOrStartRun({ only });
  const report = { products: 0, pages: 0, screens: 0, newVersions: 0, unchanged: 0, outcomes: { ok: 0, degraded: 0, blocked: 0, error: 0 }, problems: [], ...run.report, runId: run.id, resumed: run.resumed };
  const progress = run.progress;
  let browser;
  const stageContext = {
    runId: run.id, store, storage, report, delayMs, settleMs,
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

const STAGE_STEPS = {
  async seed(product, { store, report }) {
    const productId = await store.upsertProduct(product);
    await store.upsertPage(productId, product.homeUrl, 'auto');
    report.products++;
    report.pages++;
    return 'done';
  },

  async capture(product, { runId, store, storage, report, delayMs, settleMs, browser }) {
    // Upserts return the ids the seed stage wrote.
    const productId = await store.upsertProduct(product);
    // A picker failure is reported and the Product falls back to its home page only.
    let pageUrls = [product.homeUrl];
    try {
      pageUrls = await pickPages(await browser(), product.homeUrl, { delayMs, settleMs });
    } catch (error) {
      report.problems.push({ domain: product.domain, url: product.homeUrl, stage: 'pick', outcome: 'error', reasons: [error.message.split('\n')[0]] });
    }
    let failed = false;
    for (const url of pageUrls) {
      const pageId = await store.upsertPage(productId, url, 'auto');
      if (url !== product.homeUrl) report.pages++;
      // A run killed mid-capture left some of this Page's Versions behind; start the Page clean.
      // The saved report never counted them: it is saved only after a Product's stage settles.
      await store.deleteRunVersions(runId, pageId);
      for (const viewport of VIEWPORT_ORDER) {
        let page = await captureWithRetry(await browser(), url, viewport, { delayMs, settleMs });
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
