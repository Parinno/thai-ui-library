import Link from 'next/link';
import DeviceSwitch from './device-switch';
import ItemSelect from './item-select';
import ItemTree from './item-tree';
import ScreenImage from './screen-image';
import type { Device } from '@/lib/device-mode';
import { everyItem, type TreeItem } from '@/lib/item-tree';
import { productFlowsHref, productHref, withItem } from '@/lib/links';
import type { Kind } from '@/lib/product-kinds';
import { categoryName, monthName } from '@/lib/words';

type Props = {
  kind: Kind;
  product: { id: string; name: string; domain: string; category: string | null };
  preview: { src: string; width: number; height: number; position: string } | null;
  month: string;
  months: string[];
  device: Device;
  tab: 'page-types' | 'flows';
  lead: string;
  items: TreeItem[];
  selectedId: string;
  children: React.ReactNode;
};

// What every page of one Product in one capture month shares: its header, the month and tab row, and
// the two columns below (the item tree on the left, the selected item's pane on the right).
export default function ProductShell({ kind, product, preview, month, months, device, tab, lead, items, selectedId, children }: Props) {
  const category = categoryName(product.category);
  const tabHref = (name: Props['tab'], forMonth: string) => name === 'flows'
    ? productFlowsHref(kind, product.id, forMonth, device)
    : productHref(kind, product.id, device, forMonth);
  const itemHref = (id: string) => withItem(tabHref(tab, month), id);
  const hrefs = Object.fromEntries(everyItem(items).map((item) => [item.id, itemHref(item.id)]));
  const treeLabel = tab === 'flows' ? 'Flows' : 'Page types';

  return (
    <div className="product">
      <header className="product-head">
        <span className="product-mark">
          {preview ? <ScreenImage src={preview.src} alt="" width={preview.width} height={preview.height} style={{ objectPosition: preview.position }} decoding="async" /> : null}
        </span>
        <div className="product-head-text">
          {category ? <span className="tag">{category}</span> : null}
          <h1>{product.name}</h1>
          {product.name !== product.domain ? <p className="product-domain">{product.domain}</p> : null}
          <p className="product-lead data">{lead}</p>
        </div>
      </header>

      <div className="product-bar">
        <MonthMenu key={month} month={month} months={months} hrefFor={(forMonth) => tabHref(tab, forMonth)} />
        <nav aria-label={`${product.name} views`} className="tabs">
          <ul>
            <li><Link href={tabHref('page-types', month)} aria-current={tab === 'page-types' ? 'page' : undefined}>Page types</Link></li>
            <li><Link href={tabHref('flows', month)} aria-current={tab === 'flows' ? 'page' : undefined}>Flows</Link></li>
          </ul>
        </nav>
        {kind === 'website' && tab === 'page-types' ? (
          <DeviceSwitch current={device} hrefs={{ desktop: productHref(kind, product.id, 'desktop', month), mobile: productHref(kind, product.id, 'mobile', month) }} />
        ) : null}
      </div>

      <div className={items.length > 0 ? 'product-body' : 'product-body product-body-flat'}>
        <aside className="product-side">
          {items.length > 0 ? <ItemTree label={treeLabel} items={items} selectedId={selectedId} hrefFor={itemHref} /> : null}
        </aside>
        <section className="product-pane">
          {items.length > 0 ? <ItemSelect label={treeLabel} items={items} selectedId={selectedId} hrefs={hrefs} /> : null}
          {children}
        </section>
      </div>
    </div>
  );
}

// The capture month: a menu of the months to switch to, or just the month when there is only one.
function MonthMenu({ month, months, hrefFor }: { month: string; months: string[]; hrefFor: (month: string) => string }) {
  if (months.length < 2) return <span className="month-menu"><span className="month-menu-current">{monthName(month)}</span></span>;
  return (
    <details className="month-menu">
      <summary className="month-menu-current">{monthName(month)}<span className="month-menu-chevron" aria-hidden="true" /></summary>
      <ul>
        {months.map((candidate) => (
          <li key={candidate}><Link href={hrefFor(candidate)} aria-current={candidate === month ? 'true' : undefined}>{monthName(candidate)}</Link></li>
        ))}
      </ul>
    </details>
  );
}
