#!/usr/bin/env node
// Drives the gallery in headless Chromium through one journey file and writes the evidence.
//   node .claude/skills/verify/scripts/run-journey.mjs <journey.mjs> [--viewport desktop|mobile] [--base URL]
// The base URL defaults to the gallery started by gallery.mjs. A journey file is
//   export default async ({ page, base, step, check, allow }) => { ... }
// step(name) saves a full-page screenshot and the ARIA tree; check(name, ok, detail) records PASS or FAIL;
// allow(regex) accepts console errors or HTTP failures the journey causes on purpose (a 404 it visits).
// Evidence: .verify/evidence/<stamp>-<journey>-<viewport>/ with report.json. Exit 0 only when every check
// passes and nothing unexpected failed in the console or on the network.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const STEP_MS = 15_000;
const WATCHDOG_MS = 180_000;
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 900 } },
  mobile: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
};

const args = process.argv.slice(2);
const option = (name, fallback) => { const index = args.indexOf(`--${name}`); return index === -1 ? fallback : args[index + 1]; };
const journeyFile = args.find((arg, index) => !arg.startsWith('--') && !args[index - 1]?.startsWith('--'));
if (!journeyFile) { console.error('Usage: run-journey.mjs <journey.mjs> [--viewport desktop|mobile] [--base URL]'); process.exit(2); }
const viewportName = option('viewport', 'desktop');
const stateFile = path.join(REPO, '.verify/gallery.json');
const base = (option('base') ?? (fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')).base : null))?.replace(/\/$/, '');
if (!base) { console.error('No --base and no running gallery. Run gallery.mjs start first.'); process.exit(2); }

const journeyName = path.basename(journeyFile, '.mjs');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const evidenceDir = path.join(REPO, '.verify/evidence', `${stamp}-${journeyName}-${viewportName}`);
fs.mkdirSync(evidenceDir, { recursive: true });

const report = { journey: path.resolve(journeyFile), base, viewport: viewportName, startedAt: new Date().toISOString(), steps: [], checks: [], consoleErrors: [], badResponses: [], allowed: [] };
const allowList = [];
const allowed = (text) => allowList.some((pattern) => pattern.test(text));
const write = () => fs.writeFileSync(path.join(evidenceDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);

const watchdog = setTimeout(() => {
  report.checks.push({ name: `finished within ${WATCHDOG_MS / 1000}s`, ok: false });
  write();
  console.error(`gave up after ${WATCHDOG_MS / 1000}s; evidence in ${evidenceDir}`);
  process.exit(1);
}, WATCHDOG_MS);

const browser = await chromium.launch();
const context = await browser.newContext({ ...VIEWPORTS[viewportName], locale: 'en-US' });
const page = await context.newPage();
page.setDefaultTimeout(STEP_MS);
page.setDefaultNavigationTimeout(STEP_MS);
page.on('pageerror', (error) => report.consoleErrors.push(`pageerror: ${error.message}`));
page.on('console', (message) => { if (message.type() === 'error') report.consoleErrors.push(message.text()); });
page.on('response', (response) => { if (response.status() >= 400) report.badResponses.push(`${response.status()} ${response.url()}`); });
page.on('requestfailed', (request) => { if (!/ERR_ABORTED/.test(request.failure()?.errorText ?? '')) report.badResponses.push(`failed ${request.url()} ${request.failure()?.errorText}`); });

let stepNumber = 0;
const step = async (name) => {
  stepNumber += 1;
  const file = `${String(stepNumber).padStart(2, '0')}-${name}`;
  await page.waitForLoadState('networkidle', { timeout: STEP_MS }).catch(() => {});
  await page.screenshot({ path: path.join(evidenceDir, `${file}.png`), fullPage: true });
  fs.writeFileSync(path.join(evidenceDir, `${file}.aria.yml`), await page.locator('body').ariaSnapshot());
  report.steps.push({ file, url: page.url() });
  console.log(`step ${file} ${page.url().replace(base, '')}`);
};
const check = (name, ok, detail = '') => {
  report.checks.push({ name, ok: Boolean(ok), detail: String(detail) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
};
const allow = (pattern) => allowList.push(pattern);

const { default: journey } = await import(pathToFileURL(path.resolve(journeyFile)).href);
try {
  await journey({ page, base, step, check, allow, viewport: viewportName });
} catch (error) {
  check('journey ran to the end', false, error.message.split('\n')[0]);
  await page.screenshot({ path: path.join(evidenceDir, 'crash.png'), fullPage: true }).catch(() => {});
}
await browser.close();
clearTimeout(watchdog);

report.allowed = [...report.consoleErrors, ...report.badResponses].filter(allowed);
report.consoleErrors = report.consoleErrors.filter((text) => !allowed(text));
report.badResponses = report.badResponses.filter((text) => !allowed(text));
report.passed = report.checks.length > 0 && report.checks.every((entry) => entry.ok) && !report.consoleErrors.length && !report.badResponses.length;
report.finishedAt = new Date().toISOString();
write();
for (const text of [...report.consoleErrors, ...report.badResponses]) console.log(`UNEXPECTED ${text}`);
console.log(`${report.passed ? 'PASSED' : 'FAILED'} ${report.checks.filter((entry) => entry.ok).length}/${report.checks.length} checks. Evidence: ${evidenceDir}`);
process.exit(report.passed ? 0 : 1);
