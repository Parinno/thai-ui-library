import type { Metadata } from 'next';
import { IBM_Plex_Sans_Thai_Looped } from 'next/font/google';
import SiteHeader from '@/components/site-header';
import SiteFooter from '@/components/site-footer';
import RowFocus from '@/components/row-focus';
import './globals.css';

// The pages read the published store on every request, so none of them are built ahead of time.
export const dynamic = 'force-dynamic';

const plexThai = IBM_Plex_Sans_Thai_Looped({
  weight: ['400', '500', '600', '700'],
  subsets: ['thai', 'latin'],
  display: 'swap',
});


export const metadata: Metadata = {
  title: { default: 'Thai UI Library — UI reference from Thai digital products', template: '%s · Thai UI Library' },
  description: 'Real Screens from Thai websites, sorted by pattern, for designers and AI agents who want to see how Thai products solve UI problems.',
  robots: { index: true, follow: true },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const DesignTools = process.env.NODE_ENV === 'development'
    ? (await import('@/components/design-tools')).default
    : null;

  return (
    <html lang="en" suppressHydrationWarning className={`${plexThai.className}`}>
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        <SiteHeader />
        <div className="app-shell">
          <main id="main" className="panel">{children}</main>
          <SiteFooter />
        </div>
        <RowFocus />
        {DesignTools && <DesignTools />}
      </body>
    </html>
  );
}
