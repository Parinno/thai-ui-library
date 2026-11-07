import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'About the library',
  description: 'Thai UI Library is an independent reference of Screens from Thai digital products, not affiliated with the products shown.',
};

export default function AboutPage() {
  return (
    <div className="wrap page prose">
      <header className="page-head">
        <h1>About Thai UI Library</h1>
      </header>

      <p>
        Thai UI Library collects real Screens from Thai digital products, sorted by page type,
        so designers and AI agents can see how Thai products solve each kind of UI problem before designing their own.
      </p>
      <p>
        Every image comes from a page anyone can open without signing in.
        Faces are blurred before publishing, and the images shown here are low-resolution copies with a watermark.
      </p>

      <section className="notice" aria-labelledby="notice-title">
        <h2 id="notice-title">Not affiliated with the products shown</h2>
        <p>
          Thai UI Library is independent. It is not a partner of, endorsed by or connected to any company or product
          in these Screens. Names and trademarks belong to their owners.
        </p>
      </section>

      <p>
        If you own a product shown, or find personal information in an image, <Link href="/takedown">request its removal</Link>.
      </p>
    </div>
  );
}
