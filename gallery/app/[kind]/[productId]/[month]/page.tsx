import type { Metadata } from 'next';
import Link from 'next/link';
import Pane from '@/components/pane';
import ProductShell from '@/components/product-shell';
import PublicLimit from '@/components/public-limit';
import { productSample } from '@/lib/browse-context';
import { isCaptureProblem } from '@/lib/capture-flags';
import { otherDevice, readDevice } from '@/lib/device-mode';
import { selectedItem, type TreeItem } from '@/lib/item-tree';
import { ACCESS, query } from '@/lib/library';
import { productHref } from '@/lib/links';
import { groupPageTypes } from '@/lib/page-type-groups';
import { inPageOrder } from '@/lib/page-groups';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { productMark } from '@/lib/product-previews';
import { readProductRoute } from '@/lib/product-route';
import { count, flavorTitle, kindScreensLabel, monthName, widthWord } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string; productId: string; month: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind, product, month } = readProductRoute(await params);
  return {
    title: `${product.name}, ${monthName(month)} — ${kindLabel[kind]} Screens`,
    description: `Sample Screens from ${product.name} (${product.domain}), ${kindLabel[kind]}, captured by ${monthName(month)}, in the Thai UI reference library`,
    alternates: { canonical: `/${kind}/${encodeURIComponent(product.id)}/${month}` },
  };
}

// One Product's Screens for one capture month. The sidebar lists its page types in groups; the pane
// shows the one the address names (?item=), the first group when it names none.
export default async function ProductPage({ params, searchParams }: Props) {
  const { kind, product, months, month } = readProductRoute(await params);
  const search = await searchParams;
  const device = kindDevice(kind, readDevice(search));
  const other = otherDevice(device);
  const { total, results } = productSample(kind, product.id, month, device);
  const otherTotal = kind === 'website' ? productSample(kind, product.id, month, other).total : 0;

  const pageTypes = [...Map.groupBy(results, (screen) => screen.flavor)]
    .map(([id, screens]) => ({ id, label: flavorTitle(query.getFlavor({ access: ACCESS, id })), count: screens.length }))
    .sort((a, b) => b.count - a.count);
  const items: TreeItem[] = groupPageTypes(pageTypes).map((group) => ({
    id: group.id,
    label: group.title,
    count: group.flavors.reduce((sum, pageType) => sum + pageType.count, 0),
    icon: 'group',
    children: group.flavors.map((pageType) => ({ ...pageType, icon: 'page-type' })),
  }));
  const asked = Array.isArray(search.item) ? search.item[0] : search.item;
  const selected = selectedItem(items, asked);
  const shownFlavors = selected ? new Set((selected.children ?? [selected]).map((item) => item.id)) : new Set<string>();
  const shown = inPageOrder(results.filter((screen) => shownFlavors.has(screen.flavor)));

  const lead = total === 0
    ? `No ${widthWord(kind, device)}Screens`
    : `${kindScreensLabel(kind, total, device)}${total > results.length ? ` · ${count(results.length)} public` : ''}`;

  return (
    <ProductShell
      kind={kind} product={product} preview={productMark(results)} month={month} months={months} device={device}
      tab="page-types" lead={lead} items={items} selectedId={selected?.id ?? ''}
    >
      {total === 0 || !selected ? (
        <div className="empty">
          <p>{product.name} has no {widthWord(kind, device)}Screens in {monthName(month)}{otherTotal > 0 ? `; it has ${kindScreensLabel(kind, otherTotal, other)}` : ''}.</p>
          {otherTotal > 0 ? <Link href={productHref(kind, product.id, other, month)} className="button button-quiet">Show {widthWord(kind, other)}Screens</Link> : null}
        </div>
      ) : (
        <>
          <Pane
            title={selected.label}
            screenCount={selected.count}
            screens={shown}
            context={{ kind: 'product', productKind: kind, productId: product.id, month, device }}
            labelFor={(screen) => `${flavorTitle(query.getFlavor({ access: ACCESS, id: screen.flavor }))}, ${query.getScreenSource({ access: ACCESS, id: screen.id }).pagePath}`}
            note={!selected.children && isCaptureProblem(selected.id)
              ? <p className="capture-note">These captures got an empty page instead of the product’s own design.</p> : null}
          />
          {total > results.length ? (
            <PublicLimit
              title={`Public sample: ${count(results.length)} of ${kindScreensLabel(kind, total, device)}`}
              detail="The rest is for members. Membership is not open yet."
            />
          ) : null}
        </>
      )}
    </ProductShell>
  );
}
