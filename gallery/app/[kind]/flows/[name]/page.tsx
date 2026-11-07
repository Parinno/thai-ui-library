import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readDevice } from '@/lib/device-mode';
import { ACCESS, query } from '@/lib/library';
import { kindOrNotFound } from '@/lib/kind-route';
import { flowHref, flowsHref } from '@/lib/links';
import { kindDevice, kindLabel } from '@/lib/product-kinds';
import { flowsLabel, monthName, screensLabel } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string; name: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function readFlows(params: { kind: string; name: string }) {
  const kind = kindOrNotFound(params.kind);
  const name = decodeURIComponent(params.name);
  const flows = query.listFlows({ access: ACCESS, kind, name });
  if (flows.length === 0) notFound();
  return { kind, name, flows };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind, name } = readFlows(await params);
  return {
    title: `${name} Flows — ${kindLabel[kind]}`,
    alternates: { canonical: `/${kind}/flows/${encodeURIComponent(name)}` },
  };
}

// Every Product's Flow for one task, side by side to open.
export default async function FlowNamePage({ params, searchParams }: Props) {
  const { kind, name, flows } = readFlows(await params);
  const device = kindDevice(kind, readDevice(await searchParams));

  return (
    <div className="wrap page">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href={flowsHref(kind, device)}>Flows</Link>
      </nav>
      <header className="page-head">
        <h1>{name}</h1>
        <p className="page-lead data">{flowsLabel(flows.length)}</p>
      </header>
      <ul className="row-list">
        {flows.map((flow) => (
          <li key={flow.id}>
            <Link href={flowHref(kind, flow, device)}>
              <span>{query.getProduct({ access: ACCESS, id: flow.productId }).name}</span>
              <span className="data">{monthName(flow.month)} · {screensLabel(flow.screenCount)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
