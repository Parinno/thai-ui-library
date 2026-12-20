import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import ScreenKeyNav from '@/components/screen-key-nav';
import { StepLink } from '@/components/screen-steps';
import ScreenViewer from '@/components/screen-viewer';
import { ACCESS, listImageUrlFor, openLibrary, orNotFound, query } from '@/lib/library';
import ScreenImage from '@/components/screen-image';
import { isCaptureProblem } from '@/lib/capture-flags';
import { contextLabel, listHref, pageSections, readScreenContext, resultsFor, resultsHref, screenHref, type BrowseContext } from '@/lib/browse-context';
import { productHref } from '@/lib/links';
import { kindLabel } from '@/lib/product-kinds';
import { tileFrame } from '@/lib/tile-frames';
import { screenImageName } from '@/lib/view-names';
import { capturedDate, categoryName, count, flavorTitle, sectionLabel, viewportLabel } from '@/lib/words';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function describe(id: string) {
  await openLibrary();
  const screen = orNotFound(() => query.getSection({ access: ACCESS, id }));
  const flavor = query.getFlavor({ access: ACCESS, id: screen.flavor });
  const product = query.getProduct({ access: ACCESS, id: screen.product });
  return { screen, flavor, product };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const { screen, flavor, product } = await describe(id);
  const { kind, pageName } = query.getSectionSource({ access: ACCESS, id });
  return {
    title: `${flavorTitle(flavor)} · ${product.name}`,
    description: `${flavorTitle(flavor)} on ${pageName} from ${product.name}, ${kindLabel[kind]}${kind === 'website' ? `, ${viewportLabel[screen.viewport].toLowerCase()}` : ''}, captured ${capturedDate(screen.capturedAt)}`,
    alternates: { canonical: `/screens/${encodeURIComponent(id)}` },
  };
}

// The list this Screen was opened from. If the address names a list the Screen is not in
// (an edited link), fall back to its Flavor's list.
function placeIn(context: BrowseContext, id: string) {
  const results = resultsFor(context);
  const position = results.findIndex((result) => result.id === id);
  return { context, results, position };
}

export default async function ScreenPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { screen, flavor, product } = await describe(id);
  const size = query.getSectionSize({ access: ACCESS, id });
  const source = query.getSectionSource({ access: ACCESS, id });
  const section = sectionLabel(source);
  const category = categoryName(product.category);

  const search = await searchParams;
  const asked = readScreenContext(search, screen, source.kind);

  // The address names the Kind the header shows (none means Website); make it the Screen's own.
  const namedKind = Array.isArray(search.kind) ? search.kind[0] : search.kind;
  if ((namedKind ?? 'website') !== source.kind) redirect(screenHref(id, asked));

  let place = placeIn(asked, id);
  if (place.position < 0) place = placeIn({ kind: 'flavor', productKind: source.kind, flavorId: screen.flavor, device: screen.viewport, filters: {} }, id);
  const { context, results, position } = place;

  const previous = position > 0 ? results[position - 1] : null;
  const next = position >= 0 && position < results.length - 1 ? results[position + 1] : null;
  const previousHref = previous ? screenHref(previous.id, context) : null;
  const nextHref = next ? screenHref(next.id, context) : null;
  // The whole list's addresses, so a quick run of steps can count from where the visitor is heading.
  const stepHrefs = position >= 0 ? results.map((result) => screenHref(result.id, context)) : [];
  const backHref = resultsHref(context, id);
  const scope = contextLabel(context);

  const sections = pageSections(context, id);
  const capturedOn = capturedDate(screen.capturedAt);
  const stepper = position >= 0 && results.length > 1 ? (
    <nav className="pager" aria-label="Sections in this list">
      {previousHref ? <StepLink hrefs={stepHrefs} position={position} direction={-1} label="Previous Section" keys="ArrowLeft" />
        : <button type="button" className="button button-quiet" disabled aria-label="Previous Section"><span aria-hidden="true">←</span></button>}
      <span className="pager-count data" aria-label={`Section ${count(position + 1)} of ${count(results.length)} in ${scope}`}>{count(position + 1)} / {count(results.length)}</span>
      {nextHref ? <StepLink hrefs={stepHrefs} position={position} direction={1} label="Next Section" keys="ArrowRight" />
        : <button type="button" className="button button-quiet" disabled aria-label="Next Section"><span aria-hidden="true">→</span></button>}
    </nav>
  ) : null;

  // Desktop sections sit under the wide image; mobile ones fill the rail beside the narrow one.
  const sectionStrip = sections.length > 1 ? (
            <section className={`section-strip section-strip-${screen.viewport}`} aria-labelledby="sections-title">
              <h2 id="sections-title">Sections of this page <span className="data fact-note">{sections.length === source.sectionCount ? count(sections.length) : `${count(sections.length)} of ${count(source.sectionCount)}`}</span></h2>
              <ol>
                {sections.map((sibling) => {
                  const siblingSource = query.getSectionSource({ access: ACCESS, id: sibling.id });
                  const siblingSize = query.getSectionSize({ access: ACCESS, id: sibling.id });
                  const frame = tileFrame[sibling.viewport];
                  return (
                    <li key={sibling.id}>
                      <Link href={screenHref(sibling.id, context)} aria-current={sibling.id === id ? 'page' : undefined}>
                        <span className="well" style={{ aspectRatio: frame.aspectRatio }}>
                          <ScreenImage src={listImageUrlFor(sibling)} alt="" width={siblingSize.width} height={siblingSize.height} loading="lazy" decoding="async" sizes="168px" />
                        </span>
                        <span className="data">Section {siblingSource.section}</span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </section>
          ) : null;

  return (
    <div className="wrap page">
      {stepHrefs.length > 1 ? <ScreenKeyNav hrefs={stepHrefs} position={position} /> : null}

      <Link href={backHref} className="back-link">
        <span aria-hidden="true">←</span> Back to {scope}
      </Link>

      <header className="screen-head">
        <h1>{flavorTitle(flavor)}</h1>
        <p className="screen-head-source">
          <Link href={productHref(source.kind, product.id, screen.viewport)}>{product.name}</Link>
          <span className="source-text">{source.pageName}</span>
        </p>
      </header>

      {isCaptureProblem(screen.flavor) ? (
        <p className="capture-note">This capture got an empty page instead of the product’s own design.</p>
      ) : null}

      <div className={`screen-layout screen-layout-${screen.viewport}`}>
        <div className="screen-main">
          <ScreenViewer
            key={id}
            src={screen.imageUrl}
            alt={`${flavorTitle(flavor)} Screen from ${product.name}${source.kind === 'website' ? `, ${viewportLabel[screen.viewport].toLowerCase()}` : ''}`}
            width={size.width}
            height={size.height}
            viewport={screen.viewport}
            viewName={screenImageName(id)}
            stepper={stepper}
          />

          {screen.viewport === 'desktop' ? sectionStrip : null}
        </div>

        <aside className="screen-side" aria-label="About this Screen">
          <dl className="facts">
            <div>
              <dt>Product</dt>
              <dd><Link href={productHref(source.kind, product.id, screen.viewport)}>{product.name}</Link>{category ? <span className="fact-note"> · {category}</span> : null}</dd>
            </div>
            <div>
              <dt>Page</dt>
              <dd><span className="source-text">{source.pageName}</span></dd>
            </div>
            {source.pageTitle ? <div><dt>Page title</dt><dd><span className="source-text">{source.pageTitle}</span></dd></div> : null}
            {section ? <div><dt>Section</dt><dd>{section.replace('Section ', '')}</dd></div> : null}
            {source.kind === 'website' ? <div><dt>Size</dt><dd>{viewportLabel[screen.viewport]}</dd></div> : null}
            <div><dt>Captured</dt><dd>{capturedOn}</dd></div>
            {screen.thaiRatio !== null ? <div><dt>Thai text</dt><dd>{Math.round(screen.thaiRatio * 100)}%</dd></div> : null}
          </dl>
          {screen.viewport === 'mobile' ? sectionStrip : null}
        </aside>
      </div>
    </div>
  );
}
