import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans_Thai } from 'next/font/google';
import SiteHeader from '@/components/site-header';
import { Suspense } from 'react';
import AppRail, { StaticAppRail } from '@/components/app-rail';
import SiteFooter from '@/components/site-footer';
import SampleStrip from '@/components/sample-strip';
import RowFocus from '@/components/row-focus';
import './globals.css';

// The pages read the published store on every request, so none of them are built ahead of time.
export const dynamic = 'force-dynamic';

const plexThai = IBM_Plex_Sans_Thai({
  weight: ['400', '500', '600', '700'],
  subsets: ['thai', 'latin'],
  display: 'swap',
});

// Counts and data only (see design.md).
const plexMono = IBM_Plex_Mono({
  weight: ['500'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-plex-mono',
});

export const metadata: Metadata = {
  title: { default: 'Thai UI Library — UI reference from Thai digital products', template: '%s · Thai UI Library' },
  description: 'Real Screens from Thai websites, sorted by page type, for designers and AI agents who want to see how Thai products solve UI problems.',
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${plexThai.className} ${plexMono.variable}`}>
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        <SampleStrip />
        <SiteHeader />
        <div className="app-shell">
          <Suspense fallback={<StaticAppRail />}><AppRail /></Suspense>
          <div className="app-main">
            <main id="main">{children}</main>
            <SiteFooter />
          </div>
        </div>
        <RowFocus />
      </body>
    </html>
  );
}
