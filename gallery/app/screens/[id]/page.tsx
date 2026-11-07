import type { Metadata } from 'next';
import Link from 'next/link';
import MemberPrompt from '@/components/member-prompt';
import ScreenKeyNav from '@/components/screen-key-nav';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { capturedDate, categoryName, flavorTitle, viewportLabel } from '@/lib/words';

type Props = { params: Promise<{ id: string }> };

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
  };
}

export default async function ScreenPage({ params }: Props) {
  const { id } = await params;
  const { screen, flavor, product } = describe(id);

  const size = query.getScreenSize({ access: ACCESS, id });
  const siblings = query.searchScreens({ access: ACCESS, flavor: screen.flavor, limit: 100 }).results;
  const position = siblings.findIndex((sibling) => sibling.id === id);
  const previous = position > 0 ? siblings[position - 1] : null;
  const next = position >= 0 && position < siblings.length - 1 ? siblings[position + 1] : null;
  const previousHref = previous ? `/screens/${previous.id}` : null;
  const nextHref = next ? `/screens/${next.id}` : null;
  const category = categoryName(product.category);

  return (
    <div className="wrap page">
      <ScreenKeyNav previousHref={previousHref} nextHref={nextHref} />

      <nav aria-label="เส้นทาง" className="breadcrumb">
        <Link href="/flavors">ประเภทหน้า</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/flavors/${flavor.id}`}>{flavorTitle(flavor)}</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{product.name}</span>
      </nav>

      <header className="page-head">
        <h1>{flavorTitle(flavor)}</h1>
        {flavor.nameTh ? <p className="page-alt" lang="en">{flavor.name}</p> : null}
      </header>

      <div className="screen-layout">
        <div className="screen-main">
          {position >= 0 ? (
            <div className="pager">
              {previousHref ? (
                <Link href={previousHref} className="button button-quiet" aria-keyshortcuts="ArrowLeft" rel="prev">
                  <span aria-hidden="true">←</span> ก่อนหน้า
                </Link>
              ) : <span />}
              <span className="pager-count">{position + 1} / {siblings.length}</span>
              {nextHref ? (
                <Link href={nextHref} className="button button-quiet" aria-keyshortcuts="ArrowRight" rel="next">
                  ถัดไป <span aria-hidden="true">→</span>
                </Link>
              ) : <span />}
            </div>
          ) : null}

          <figure className={`stage stage-${screen.viewport}`}>
            <img
              src={screen.imageUrl}
              alt={`ภาพหน้าจอ ${flavorTitle(flavor)} ของ ${product.name} บน${viewportLabel[screen.viewport]}`}
              width={size.width}
              height={size.height}
              decoding="async"
            />
          </figure>
        </div>

        <aside className="screen-side">
          <dl className="facts">
            <div>
              <dt>ผลิตภัณฑ์</dt>
              <dd><Link href={`/products/${product.id}`}>{product.name}</Link>{category ? <span className="fact-note"> · {category}</span> : null}</dd>
            </div>
            <div><dt>อุปกรณ์</dt><dd>{viewportLabel[screen.viewport]}</dd></div>
            <div><dt>บันทึกเมื่อ</dt><dd>{capturedDate(screen.capturedAt)}</dd></div>
            {screen.thaiRatio !== null ? (
              <div><dt>สัดส่วนข้อความไทย</dt><dd>{Math.round(screen.thaiRatio * 100)}%</dd></div>
            ) : null}
          </dl>
          <MemberPrompt title="ภาพความละเอียดเต็ม" detail="สมาชิกเท่านั้น" />
        </aside>
      </div>
    </div>
  );
}
