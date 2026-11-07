import Link from 'next/link';
import FilterGroup from './filter-group';
import type { Device } from '@/lib/device-mode';
import { kindHref, productFlowsHref, productHref } from '@/lib/links';
import { kindLabel, type Kind } from '@/lib/product-kinds';
import { categoryName, monthName } from '@/lib/words';

type Props = {
  kind: Kind;
  product: { id: string; name: string; domain: string; category: string | null };
  month: string;
  months: string[];
  device: Device;
  tab: 'page-types' | 'flows';
  lead: string;
  children: React.ReactNode;
};

// What every page of one Product in one capture month shares: breadcrumb, name, month switcher and the
// Page types / Flows tabs.
export default function ProductShell({ kind, product, month, months, device, tab, lead, children }: Props) {
  const category = categoryName(product.category);
  const tabHref = (name: Props['tab'], forMonth: string) => name === 'flows'
    ? productFlowsHref(kind, product.id, forMonth, device)
    : productHref(kind, product.id, device, forMonth);
  return (
    <div className="wrap page">
      <nav aria-label="Breadcrumb" className="breadcrumb">
        <Link href={kindHref(kind, device)}>{kindLabel[kind]}</Link>
      </nav>
      <header className="page-head">
        <h1>{product.name}</h1>
        {product.name !== product.domain ? <p className="page-alt">{product.domain}</p> : null}
        {category || lead ? <p className="page-lead data">{[category, lead].filter(Boolean).join(' · ')}</p> : null}
      </header>

      {months.length > 1 ? (
        <section className="filters" aria-label="Capture month">
          <FilterGroup
            label="Month"
            options={months.map((candidate) => ({ label: monthName(candidate), href: tabHref(tab, candidate), isCurrent: candidate === month }))}
          />
        </section>
      ) : null}

      <nav aria-label={`${product.name} views`} className="tabs">
        <ul>
          <li><Link href={tabHref('page-types', month)} aria-current={tab === 'page-types' ? 'page' : undefined}>Page types</Link></li>
          <li><Link href={tabHref('flows', month)} aria-current={tab === 'flows' ? 'page' : undefined}>Flows</Link></li>
        </ul>
      </nav>

      {children}
    </div>
  );
}
