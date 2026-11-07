import type { Metadata } from 'next';
import Link from 'next/link';
import PageStrip from '@/components/page-strip';
import ProductShell from '@/components/product-shell';
import { otherDevice, readDevice } from '@/lib/device-mode';
import { selectedItem, type TreeItem } from '@/lib/item-tree';
import { ACCESS, query } from '@/lib/library';
import { productHref } from '@/lib/links';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { readProductRoute } from '@/lib/product-route';
import { monthName, pagesLabel, sectionsLabel, widthWord } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string; productId: string; month: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind, product, month } = readProductRoute(await params);
  return {
    title: `${product.name}, ${monthName(month)} — ${kindLabel[kind]} pages`,
    description: `The pages of ${product.name} (${product.domain}), ${kindLabel[kind]}, captured by ${monthName(month)}, in the Thai UI reference library`,
    alternates: { canonical: `/${kind}/${encodeURIComponent(product.id)}/${month}` },
  };
}

// One Product's pages for one capture month. The sidebar lists them; the pane shows the one the address
// names (?item=), the first when it names none, as one long image. Desktop and Mobile list the same pages.
export default async function ProductPagesPage({ params, searchParams }: Props) {
  const { kind, product, months, month } = readProductRoute(await params);
  const search = await searchParams;
  const device = kindDevice(kind, readDevice(search));
  const other = otherDevice(device);
  const screens = query.listScreens({ access: ACCESS, kind, product: product.id, month, viewport: device });
  const otherCount = kind === 'website' ? query.listScreens({ access: ACCESS, kind, product: product.id, month, viewport: other }).length : 0;

  const items: TreeItem[] = screens.map((screen) => ({ id: screen.pageId, label: screen.pageTitle ?? screen.pagePath, icon: 'page' }));
  const asked = Array.isArray(search.item) ? search.item[0] : search.item;
  const selected = selectedItem(items, asked);
  const screen = screens.find((candidate) => candidate.pageId === selected?.id);

  return (
    <ProductShell
      kind={kind} product={product} month={month} months={months} device={device}
      tab="pages" lead={screens.length > 0 ? pagesLabel(screens.length) : `No ${widthWord(kind, device)}pages`} items={items} selectedId={selected?.id ?? ''}
    >
      {screen ? (
        <>
          <header className="pane-head">
            <h2 className="source-text">{screen.pageTitle ?? screen.pagePath}</h2>
            <p className="data">{screen.pagePath} · {sectionsLabel(screen.sectionCount)}</p>
          </header>
          <PageStrip screen={screen} context={{ kind: 'page', productKind: kind, productId: product.id, month, pageId: screen.pageId, device }} />
        </>
      ) : (
        <div className="empty">
          <p>{product.name} has no {widthWord(kind, device)}pages in {monthName(month)}{otherCount > 0 ? `; it has ${pagesLabel(otherCount)} at ${widthWord(kind, other).trim()} size` : ''}.</p>
          {otherCount > 0 ? <Link href={productHref(kind, product.id, other, month)} className="button button-quiet">Show {widthWord(kind, other).trim()}</Link> : null}
        </div>
      )}
    </ProductShell>
  );
}
