import type { Metadata } from 'next';
import Link from 'next/link';
import { ACCESS, openLibrary, query } from '@/lib/library';
import { kindOrNotFound } from '@/lib/kind-route';
import { flowNameHref } from '@/lib/links';
import { kindLabel } from '@/lib/product-kinds';
import { count, flowsLabel, screensLabel } from '@/lib/words';

type Props = {
  params: Promise<{ kind: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const kind = kindOrNotFound((await params).kind);
  return {
    title: `${kindLabel[kind]} Flows`,
    description: `Flows, the Screens of one task in order, across Thai ${kindLabel[kind]} Products`,
    alternates: { canonical: `/${kind}/flows` },
  };
}

// The tasks Flows were captured for in one Product Kind, across Products.
export default async function FlowsPage({ params }: Props) {
  const kind = kindOrNotFound((await params).kind);
  await openLibrary();
  const names = query.listFlowNames({ access: ACCESS, kind });

  return (
    <div className="wrap page">
      <header className="page-head catalogue-head">
        <h1>Flows</h1>
        <p className="catalogue-description">Follow a task from the first screen to the last and compare how different products guide users through it.</p>
        {names.length > 0 ? <p className="page-lead data">{flowsLabel(names.reduce((sum, name) => sum + name.flowCount, 0))}</p> : null}
      </header>
      {names.length === 0 ? (
        <p className="empty">No Flows yet</p>
      ) : (
        <ul className="row-list">
          {names.map((name) => (
            <li key={name.name}>
              <Link href={flowNameHref(kind, name.name)}>
                <span><span className="card-copy">{name.name}</span></span>
                <span className="data"><span className="card-copy">{flowsLabel(name.flowCount)} · {count(name.productCount)} {name.productCount === 1 ? 'Product' : 'Products'} · {screensLabel(name.screenCount)}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
