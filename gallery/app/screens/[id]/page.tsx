import type { Metadata } from 'next';
import Link from 'next/link';
import PublicLimit from '@/components/public-limit';
import ScreenKeyNav from '@/components/screen-key-nav';
import ScreenViewer from '@/components/screen-viewer';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { contextLabel, readScreenContext, resultsFor, resultsHref, screenHref, type BrowseContext } from '@/lib/browse-context';
import { capturedDate, categoryName, flavorTitle, viewportLabel } from '@/lib/words';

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
    description: `${flavorTitle(flavor)}ของ ${product.name} บน${viewportLabel[screen.viewport]} บันทึกเมื่อ ${capturedDate(screen.capturedAt)}`,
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
        <span aria-hidden="true">←</span> กลับไปที่ {scope}
      </Link>

      <header className="page-head">
        <h1>{flavorTitle(flavor)}</h1>
        {flavor.nameTh ? <p className="page-alt" lang="en">{flavor.name}</p> : null}
      </header>

      <div className="screen-layout">
        <div className="screen-main">
          {position >= 0 && results.length > 1 ? (
            <nav className="pager" aria-label="หน้าจอในรายการเดียวกัน">
              {previousHref ? (
                <Link href={previousHref} className="button button-quiet" aria-keyshortcuts="ArrowLeft" rel="prev">
                  <span aria-hidden="true">←</span> ก่อนหน้า
                </Link>
              ) : <span />}
              <span className="pager-count">
                {(position + 1).toLocaleString('th-TH')} / {results.length.toLocaleString('th-TH')}
                <span className="pager-scope">ใน{scope}</span>
              </span>
              {nextHref ? (
                <Link href={nextHref} className="button button-quiet" aria-keyshortcuts="ArrowRight" rel="next">
                  ถัดไป <span aria-hidden="true">→</span>
                </Link>
              ) : <span />}
            </nav>
          ) : null}

          <ScreenViewer
            key={id}
            src={screen.imageUrl}
            alt={`ภาพหน้าจอ ${flavorTitle(flavor)} ของ ${product.name} บน${viewportLabel[screen.viewport]}`}
            width={size.width}
            height={size.height}
            viewport={screen.viewport}
          />
        </div>

        <aside className="screen-side">
          <dl className="facts">
            <div>
              <dt>ผลิตภัณฑ์</dt>
              <dd><Link href={`/products/${encodeURIComponent(product.id)}`}>{product.name}</Link>{category ? <span className="fact-note"> · {category}</span> : null}</dd>
            </div>
            <div><dt>อุปกรณ์</dt><dd>{viewportLabel[screen.viewport]}</dd></div>
            <div><dt>บันทึกเมื่อ</dt><dd>{capturedDate(screen.capturedAt)}</dd></div>
          </dl>
          {screen.thaiRatio !== null ? (
            <details className="more-facts">
              <summary>รายละเอียดเพิ่มเติม</summary>
              <dl className="facts">
                <div><dt>สัดส่วนข้อความไทย</dt><dd>{Math.round(screen.thaiRatio * 100)}%</dd></div>
              </dl>
            </details>
          ) : null}
          <PublicLimit title="ภาพความละเอียดต่ำสำหรับสาธารณะ" detail="ภาพความละเอียดเต็มสำหรับสมาชิก ซึ่งยังไม่เปิดให้บริการ" />
        </aside>
      </div>
    </div>
  );
}
