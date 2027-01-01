// What a shot must look like to be kept, and the browser each device size is shot with. The collector takes the shots
// (collector/page-capture.mjs) and the data service reads them back (src/capture-ingest.mjs), so both use these.
export const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
export const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

export const DEVICE_VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, userAgent: DESKTOP_UA },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: MOBILE_UA },
};

// A not-found page answers 404 or 410 by design: asked for as one, that status is not a block. A designed empty page may
// say very little, but it leads somewhere; a server's bare error text has no link.
export function isBlocked(r) {
  const designed = r.emptyPage === 'not-found' && [404, 410].includes(r.status);
  const thin = r.emptyPage ? r.linkCount === 0 : r.textLen !== undefined && r.textLen < 200;
  return !!(r.error || (r.status >= 400 && !designed) || r.blockText || r.cssFailed || r.loadError || thin);
}
