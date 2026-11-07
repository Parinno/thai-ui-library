import type { Metadata } from 'next';
import Pane from '@/components/pane';
import ProductShell from '@/components/product-shell';
import PublicLimit from '@/components/public-limit';
import { readDevice } from '@/lib/device-mode';
import { selectedItem, type TreeItem } from '@/lib/item-tree';
import { ACCESS, query } from '@/lib/library';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { productMark } from '@/lib/product-previews';
import { readProductRoute } from '@/lib/product-route';
import { productSample } from '@/lib/browse-context';
import { capturedDate, count, flavorTitle, flowsLabel, monthName, screensLabel } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string; productId: string; month: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind, product, month } = readProductRoute(await params);
  return {
    title: `${product.name} Flows, ${monthName(month)} — ${kindLabel[kind]}`,
    alternates: { canonical: `/${kind}/${encodeURIComponent(product.id)}/${month}/flows` },
  };
}

// One Product's Flows for one capture month. The sidebar lists them; the pane shows the one the address
// names (?item=), the first when it names none, with its Screens in the order of the task.
export default async function ProductFlowsPage({ params, searchParams }: Props) {
  const { kind, product, months, month } = readProductRoute(await params);
  const search = await searchParams;
  const device = kindDevice(kind, readDevice(search));
  const flows = query.listFlows({ access: ACCESS, kind, product: product.id, month });
  const items: TreeItem[] = flows.map((flow) => ({ id: flow.id, label: flow.name, count: flow.screenCount, icon: 'flow' }));
  const asked = Array.isArray(search.item) ? search.item[0] : search.item;
  const selected = selectedItem(items, asked);
  const flow = selected ? query.getFlow({ access: ACCESS, id: selected.id }) : null;

  return (
    <ProductShell
      kind={kind} product={product} preview={productMark(productSample(kind, product.id, month, device).results)} month={month} months={months} device={device}
      tab="flows" lead={flows.length > 0 ? flowsLabel(flows.length) : ''} items={items} selectedId={selected?.id ?? ''}
    >
      {flow ? (
        <>
          <Pane
            title={flow.name}
            screenCount={flow.screenCount}
            screens={flow.screens}
            context={{ kind: 'flow', productKind: kind, flowId: flow.id, device: flow.screens[0].viewport }}
            labelFor={(screen, index) => `${index + 1}. ${flavorTitle(query.getFlavor({ access: ACCESS, id: screen.flavor }))}`}
            note={<p className="pane-note data">Captured {capturedDate(flow.capturedAt)}</p>}
          />
          {flow.screenCount > flow.screens.length ? (
            <PublicLimit
              title={`Public sample: ${count(flow.screens.length)} of ${screensLabel(flow.screenCount)}`}
              detail="The rest is for members. Membership is not open yet."
            />
          ) : null}
        </>
      ) : (
        <p className="empty">No Flows yet</p>
      )}
    </ProductShell>
  );
}
