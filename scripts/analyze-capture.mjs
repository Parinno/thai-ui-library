// Summarise results.json into results.csv + the numbers the README asks about.
import fs from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const { sites, results } = JSON.parse(fs.readFileSync(path.join(HERE, 'results.json'), 'utf8'));
const TILE_CSS = { desktop: 2576, mobile: 1288 }; // 2576 px tile; mobile is DPR 2
const caps = results.filter((r) => r.viewport === 'desktop' || r.viewport === 'mobile').filter((r) => !r.error && r.height);

const cols = ['site', 'pageKind', 'viewport', 'stealth', 'status', 'blockText', 'lang', 'thaiRatio', 'heightNoScroll', 'height', 'tiles',
  'innerScroller', 'imgTotal', 'belowFold', 'belowLoadedNoScroll', 'belowLoadedScrolled', 'overlaysInitial', 'popupStepsFired', 'overlaysLeftAfterClicks', 'lateOverlays', 'vendors', 'msScroll', 'msShot', 'msTotal', 'shot', 'url'];
const rows = [cols.join(',')];
for (const r of results.filter((x) => x.viewport !== 'probe-default')) {
  const log = r.popupLog || [];
  const beforeHide = log.find((s) => s.step === 'hide-fixed');
  const row = {
    ...r, tiles: r.height ? Math.ceil(r.height / TILE_CSS[r.viewport]) : '',
    imgTotal: r.imgScrolled?.total, belowFold: r.imgScrolled?.below,
    belowLoadedNoScroll: r.imgAfterNoScrollShot?.belowLoaded, belowLoadedScrolled: r.imgScrolled?.belowLoaded,
    overlaysInitial: (r.overlaysInitial || []).filter((o) => o.kind !== 'header').map((o) => o.kind).join(' '),
    popupStepsFired: log.filter((s) => (Array.isArray(s.fired) ? s.fired.length : s.fired && s.step !== 'escape') && s.before.join() !== s.after.join()).map((s) => s.step).join(' '),
    overlaysLeftAfterClicks: beforeHide ? beforeHide.before.join(' ') : '',
    lateOverlays: (r.overlaysAfterScroll || []).map((o) => o.kind).join(' '),
    vendors: (r.vendors || []).join(' '),
  };
  rows.push(cols.map((c) => JSON.stringify(row[c] ?? '')).join(','));
}
fs.writeFileSync(path.join(HERE, 'results.csv'), rows.join('\n'));

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
for (const vp of ['desktop', 'mobile']) {
  const hs = caps.filter((r) => r.viewport === vp).map((r) => r.height);
  console.log(vp, 'n', hs.length, 'min', Math.min(...hs), 'median', pct(hs, 0.5), 'p90', pct(hs, 0.9), 'max', Math.max(...hs));
  const tiles = hs.map((h) => Math.ceil(h / TILE_CSS[vp]));
  console.log('  tiles raw', tiles.reduce((a, b) => a + b, 0), 'dist', JSON.stringify(tiles.sort((a, b) => a - b)));
}

// popup strategy hit rates
const kinds = {}; const stepWins = {};
for (const r of caps) {
  for (const o of r.overlaysInitial || []) if (o.kind !== 'header') kinds[o.kind] = (kinds[o.kind] || 0) + 1;
  for (const s of r.popupLog || []) {
    const removed = s.before.length - s.after.length;
    if (removed > 0) { stepWins[s.step] = stepWins[s.step] || { pages: 0, removed: 0 }; stepWins[s.step].pages++; stepWins[s.step].removed += removed; }
  }
}
console.log('overlay kinds seen (initial, pages*count)', kinds);
console.log('overlays removed per step', stepWins);
const consentPages = caps.filter((r) => (r.overlaysInitial || []).some((o) => o.kind === 'consent'));
const consentClicked = consentPages.filter((r) => { const h = (r.popupLog || []).find((s) => s.step === 'hide-fixed'); return h && !h.before.includes('consent'); });
console.log('consent banners', consentPages.length, 'cleared by clicking', consentClicked.length);
console.log('late overlays after scroll', caps.filter((r) => r.overlaysAfterScroll?.length).map((r) => `${r.site}/${r.pageKind}/${r.viewport}:${r.overlaysAfterScroll.map((o) => o.kind)}`));

// lazy loading
const lazy = caps.filter((r) => r.imgNoScroll?.below > 0);
const missNo = lazy.filter((r) => r.imgAfterNoScrollShot.belowLoaded < r.imgAfterNoScrollShot.below);
const missScr = lazy.filter((r) => r.imgScrolled.belowLoaded < r.imgScrolled.below);
console.log('pages with below-fold imgs', lazy.length, 'unloaded without scroll', missNo.length, 'unloaded after scroll', missScr.length);
console.log('  unloaded imgs no-scroll', lazy.reduce((a, r) => a + r.imgAfterNoScrollShot.below - r.imgAfterNoScrollShot.belowLoaded, 0), 'of', lazy.reduce((a, r) => a + r.imgAfterNoScrollShot.below, 0),
  '| after scroll', lazy.reduce((a, r) => a + r.imgScrolled.below - r.imgScrolled.belowLoaded, 0), 'of', lazy.reduce((a, r) => a + r.imgScrolled.below, 0));
console.log('  height grew after scroll', caps.filter((r) => r.height > r.heightNoScroll * 1.05).map((r) => `${r.site}/${r.pageKind}/${r.viewport} ${r.heightNoScroll}->${r.height}`));
const ms = (k) => { const a = caps.map((r) => r[k]).filter(Boolean); return `median ${pct(a, 0.5)} p90 ${pct(a, 0.9)} max ${Math.max(...a)}`; };
console.log('ms scroll', ms('msScroll'), '| ms shot', ms('msShot'), '| ms total per page', ms('msTotal'));
console.log('inner scrollers', caps.filter((r) => r.innerScroller).map((r) => `${r.site}/${r.pageKind}/${r.viewport}`));
console.log('clipped/error shots', caps.filter((r) => r.shot !== 'ok').map((r) => `${r.site}/${r.pageKind}/${r.viewport}:${r.shot}`));

// blocking + language
for (const s of sites) {
  const probe = results.find((r) => r.site === s.site && r.viewport === 'probe-default');
  const main = results.find((r) => r.site === s.site && r.viewport === 'desktop' && r.pageKind === 'home');
  const n = caps.filter((r) => r.site === s.site).length;
  console.log(s.site.padEnd(22), 'probe', probe?.status, probe?.blockText || '', `lang=${probe?.lang} th=${probe?.thaiRatio}`, '| main', main?.status, main?.blockText || '', `lang=${main?.lang} th=${main?.thaiRatio}`, `stealth=${s.stealthBlocked ?? '-'}`, 'captures', n, 'sec', s.secondary.map((x) => x.kind).join('+'), main?.finalUrl !== s.home ? '-> ' + main?.finalUrl : '');
}
