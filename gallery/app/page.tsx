import Link from 'next/link';
import ScreenGrid from '@/components/screen-grid';
import { ACCESS, query } from '@/lib/library';
import { homeSample } from '@/lib/home-sample';
import { count, flavorTitle } from '@/lib/words';

export default function HomePage() {
  const flavors = query.listFlavors({ access: ACCESS });
  const productCount = query.listProducts({ access: ACCESS }).length;
  const screenCount = flavors.reduce((sum, flavor) => sum + flavor.screenCount, 0);
  const sample = homeSample();
  const popularFlavors = [...flavors].sort((a, b) => b.screenCount - a.screenCount).slice(0, 8);

  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <p className="eyebrow">UI reference from Thai digital products</p>
            <h1>See how Thai products design each screen</h1>
            <p className="hero-lead">
              Real Screens from Thai websites, sorted by page type,
              for designers and AI agents to reference before they design.
            </p>
            <div className="hero-actions">
              <Link href="/flavors" className="button">Browse by page type</Link>
              <Link href="/about" className="button button-quiet">About the library</Link>
            </div>
            <dl className="stats">
              <div><dt>Screens</dt><dd>{count(screenCount)}</dd></div>
              <div><dt>Products</dt><dd>{count(productCount)}</dd></div>
              <div><dt>Page types</dt><dd>{count(flavors.length)}</dd></div>
            </dl>
          </div>
          {sample.length >= 3 ? (
            <div className="hero-collage" aria-hidden="true">
              {sample.slice(0, 3).map((screen) => (
                <img key={screen.id} src={screen.imageUrl} alt="" decoding="async" />
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <h2>Sample Screens</h2>
            <Link href="/flavors" className="text-link">Browse by page type</Link>
          </div>
          {sample.length === 0 ? <p className="empty">The library has no Screens yet.</p> : <ScreenGrid screens={sample} context={{ kind: 'home' }} />}
        </div>
      </section>

      {popularFlavors.length > 0 ? (
        <section className="section section-tinted">
          <div className="wrap">
            <div className="section-head">
              <h2>Page types</h2>
              <Link href="/flavors" className="text-link">All page types</Link>
            </div>
            <ul className="chip-list">
              {popularFlavors.map((flavor) => (
                <li key={flavor.id}>
                  <Link href={`/flavors/${flavor.id}`} className="chip">
                    {flavorTitle(flavor)}
                    <span className="chip-count">{count(flavor.screenCount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
    </>
  );
}
