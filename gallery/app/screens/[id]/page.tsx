import type { Metadata } from 'next';
import Link from 'next/link';
import PublicLimit from '@/components/public-limit';
import ScreenKeyNav from '@/components/screen-key-nav';
import ScreenViewer from '@/components/screen-viewer';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { contextLabel, readScreenContext, resultsFor, resultsHref, screenHref, type BrowseContext } from '@/lib/browse-context';
import { capturedDate, categoryName, count, flavorTitle, sectionLabel, viewportLabel } from '@/lib/words';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function describe(id: string) {
  const screen = orNotFound(() => query.getScreen({ access: ACCESS, id }));
  const flavor = query.getFlavor({ access: ACCESS, id: screen.flavor });
  const product = query.getProduct({ access: ACCESS, id: screen.product });
  return { screen, flavor, product };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const { screen, flavor, product } = describe(id);
  return {
    title: `${flavorTitle(flavor)} · ${product.name}`,
    description: `${flavorTitle(flavor)} from ${product.name}, ${viewportLabel[screen.viewport].toLowerCase()}, captured ${capturedDate(screen.capturedAt)}`,
    alternates: { canonical: `/screens/${encodeURIComponent(id)}` },
  };
}

// The list this Screen was opened from. If the address names a list the Screen is not in
// (an edited link, or a Screen past the public sample), fall back to its Flavor's sample.
function placeIn(context: BrowseContext, id: string) {
  const results = resultsFor(context);
  const position = results.findIndex((result) => result.id === id);
  return { context, results, position };
}

export default async function ScreenPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { screen, flavor, product } = describe(id);
  const size = query.getScreenSize({ access: ACCESS, id });
  const source = query.getScreenSource({ access: ACCESS, id });
  const section = sectionLabel(source);
  const category = categoryName(product.category);

  let place = placeIn(readScreenContext(await searchParams, screen), id);
  if (place.position < 0) place = placeIn({ kind: 'flavor', flavorId: screen.flavor, filters: {} }, id);
  const { context, results, position } = place;

  const previous = position > 0 ? results[position - 1] : null;
  const next = position >= 0 && position < results.length - 1 ? results[position + 1] : null;
  const previousHref = previous ? screenHref(previous.id, context) : null;
  const nextHref = next ? screenHref(next.id, context) : null;
  const backHref = resultsHref(context, id);
  const scope = contextLabel(context);

  return (
    <div className="wrap page">
      <ScreenKeyNav previousHref={previousHref} nextHref={nextHref} />

      <Link href={backHref} className="back-link">
        <span aria-hidden="true">←</span> Back to {scope}
      </Link>

      <header className="page-head">
        <h1>{flavorTitle(flavor)}</h1>
      </header>

      <div className="screen-layout">
        <div className="screen-main">
          {position >= 0 && results.length > 1 ? (
            <nav className="pager" aria-label="Screens in this list">
              {previousHref ? (
                <Link href={previousHref} className="button button-quiet" aria-keyshortcuts="ArrowLeft" rel="prev">
                  <span aria-hidden="true">←</span> Previous
                </Link>
              ) : <span />}
              <span className="pager-count">
                {count(position + 1)} / {count(results.length)}
                <span className="pager-scope">in {scope}</span>
              </span>
              {nextHref ? (
                <Link href={nextHref} className="button button-quiet" aria-keyshortcuts="ArrowRight" rel="next">
                  Next <span aria-hidden="true">→</span>
                </Link>
              ) : <span />}
            </nav>
          ) : null}

          <ScreenViewer
            key={id}
            src={screen.imageUrl}
            alt={`${flavorTitle(flavor)} Screen from ${product.name}, ${viewportLabel[screen.viewport].toLowerCase()}`}
            width={size.width}
            height={size.height}
            viewport={screen.viewport}
          />
        </div>

        <aside className="screen-side">
          <dl className="facts">
            <div>
              <dt>Product</dt>
              <dd><Link href={`/products/${encodeURIComponent(product.id)}`}>{product.name}</Link>{category ? <span className="fact-note"> · {category}</span> : null}</dd>
            </div>
            <div>
              <dt>Page</dt>
              <dd><span className="source-text">{source.pageTitle ?? source.pagePath}</span>{section ? <span className="fact-note"> · {section}</span> : null}</dd>
            </div>
            <div><dt>Device</dt><dd>{viewportLabel[screen.viewport]}</dd></div>
            <div><dt>Captured</dt><dd>{capturedDate(screen.capturedAt)}</dd></div>
          </dl>
          {screen.thaiRatio !== null ? (
            <details className="more-facts">
              <summary>More details</summary>
              <dl className="facts">
                <div><dt>Thai text share</dt><dd>{Math.round(screen.thaiRatio * 100)}%</dd></div>
              </dl>
            </details>
          ) : null}
          <PublicLimit title="Low-resolution public image" detail="Full resolution is for members. Membership is not open yet." />
        </aside>
      </div>
    </div>
  );
}
