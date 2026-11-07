import type { Metadata } from 'next';
import Link from 'next/link';
import ProductShell from '@/components/product-shell';
import { readDevice } from '@/lib/device-mode';
import { ACCESS, query } from '@/lib/library';
import { flowHref } from '@/lib/links';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { readProductRoute } from '@/lib/product-route';
import { flowsLabel, monthName, screensLabel } from '@/lib/words';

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

// One Product's Flows for one capture month.
export default async function ProductFlowsPage({ params, searchParams }: Props) {
  const { kind, product, months, month } = readProductRoute(await params);
  const device = kindDevice(kind, readDevice(await searchParams));
  const flows = query.listFlows({ access: ACCESS, kind, product: product.id, month });

  return (
    <ProductShell kind={kind} product={product} month={month} months={months} device={device} tab="flows" lead={flows.length > 0 ? flowsLabel(flows.length) : ''}>
      {flows.length === 0 ? (
        <p className="empty">No Flows yet</p>
      ) : (
        <ul className="row-list">
          {flows.map((flow) => (
            <li key={flow.id}>
              <Link href={flowHref(kind, flow, device)}>
                <span>{flow.name}</span>
                <span className="data">{screensLabel(flow.screenCount)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ProductShell>
  );
}
