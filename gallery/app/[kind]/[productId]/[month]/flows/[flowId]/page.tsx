import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import PublicLimit from '@/components/public-limit';
import ScreenCard from '@/components/screen-card';
import { cardAnchor, screenHref } from '@/lib/browse-context';
import { readDevice } from '@/lib/device-mode';
import { ACCESS, orNotFound, query } from '@/lib/library';
import { kindHref, productFlowsHref, productHref } from '@/lib/links';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { readProductRoute } from '@/lib/product-route';
import { capturedDate, count, flavorTitle, monthName, screensLabel } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string; productId: string; month: string; flowId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// A Flow belongs to the Product, Kind and month in its address.
function readFlow(params: Awaited<Props['params']>) {
  const route = readProductRoute(params);
  const flow = orNotFound(() => query.getFlow({ access: ACCESS, id: decodeURIComponent(params.flowId) }));
  if (flow.productId !== route.product.id || flow.kind !== route.kind || flow.month !== route.month) notFound();
  return { ...route, flow };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind, product, flow } = readFlow(await params);
  return {
    title: `${flow.name} — ${product.name} ${kindLabel[kind]} Flow`,
    alternates: { canonical: `/${kind}/${encodeURIComponent(product.id)}/${flow.month}/flows/${encodeURIComponent(flow.id)}` },
  };
}

// One Flow: its Screens in the order of the task.
export default async function FlowPage({ params, searchParams }: Props) {
  const { kind, product, month, flow } = readFlow(await params);
  const device = kindDevice(kind, readDevice(await searchParams));
  const context = { kind: 'flow', productKind: kind, flowId: flow.id, device: flow.screens[0].viewport } as const;

  return (
    <div className="wrap page">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href={kindHref(kind, device)}>{kindLabel[kind]}</Link>
        <span aria-hidden="true">/</span>
        <Link href={productHref(kind, product.id, device, month)}>{product.name}</Link>
        <span aria-hidden="true">/</span>
        <Link href={productFlowsHref(kind, product.id, month, device)}>Flows</Link>
      </nav>
      <header className="page-head">
        <h1>{flow.name}</h1>
        <p className="page-lead data">{screensLabel(flow.screenCount)} · {monthName(month)} · captured {capturedDate(flow.capturedAt)}</p>
      </header>

      <ol className={`screen-grid screen-grid-${flow.screens[0].viewport}`} aria-label={`${flow.name} Screens in order`}>
        {flow.screens.map((screen, index) => {
          const source = query.getScreenSource({ access: ACCESS, id: screen.id });
          const title = `${index + 1}. ${flavorTitle(query.getFlavor({ access: ACCESS, id: screen.flavor }))}`;
          return (
            <li key={screen.id} id={cardAnchor(screen.id)}>
              <ScreenCard screen={screen} href={screenHref(screen.id, context)} text={{ title, subtitle: source.pageTitle, subtitleIsSource: true }} sectionCount={1} priority={index < 4} />
            </li>
          );
        })}
      </ol>

      {flow.screenCount > flow.screens.length ? (
        <PublicLimit
          title={`Public sample: ${count(flow.screens.length)} of ${screensLabel(flow.screenCount)}`}
          detail="The rest is for members. Membership is not open yet."
        />
      ) : null}
    </div>
  );
}
