import Link from 'next/link';
import DeviceSwitch from './device-switch';
import ItemSelect from './item-select';
import ProductIcon from './product-icon';
import MonthMenu from './month-menu';
import ItemTree from './item-tree';
import type { Device } from '@/lib/device-mode';
import { everyItem, type TreeItem } from '@/lib/item-tree';
import { productFlowsHref, productHref, productPatternsHref, withItem } from '@/lib/links';
import type { Kind } from '@/lib/product-kinds';
import { categoryName, monthName } from '@/lib/words';

type Props = {
  kind: Kind;
  product: { id: string; name: string; domain: string; category: string | null; iconUrl: string | null; iconWidth: number | null; iconHeight: number | null };
  month: string;
  months: string[];
  device: Device;
  tab: 'pages' | 'patterns' | 'flows';
  lead: string;
  items: TreeItem[];
  selectedId: string;
  children: React.ReactNode;
};

// What every page of one Product in one capture month shares: its header, the month and tab row, and
// the two columns below (the item tree on the left, the selected item's pane on the right).
export default function ProductShell({ kind, product, month, months, device, tab, lead, items, selectedId, children }: Props) {
  const category = categoryName(product.category);
  const tabHref = (name: Props['tab'], forMonth: string, forDevice = device) => name === 'flows'
    ? productFlowsHref(kind, product.id, forMonth, forDevice)
    : name === 'patterns' ? productPatternsHref(kind, product.id, forMonth, forDevice)
    : productHref(kind, product.id, forDevice, forMonth);
  const itemHref = (id: string) => withItem(tabHref(tab, month), id);
  const hrefs = Object.fromEntries(everyItem(items).map((item) => [item.id, itemHref(item.id)]));
  const treeLabel = tab === 'flows' ? 'Flows' : tab === 'patterns' ? 'Patterns' : 'Pages';

  return (
    <div className="product">
      <header className="product-head">
        <ProductIcon name={product.name} iconUrl={product.iconUrl} iconWidth={product.iconWidth} iconHeight={product.iconHeight} size="large" priority />
        <div className="product-head-text">
          {category ? <span className="tag">{category}</span> : null}
          <h1>{product.name}</h1>
          {product.name !== product.domain ? <p className="product-domain">{product.domain}</p> : null}
          <p className="product-lead data">{lead}</p>
        </div>
      </header>

      <div className="product-bar">
        {months.length > 1
          ? <MonthMenu key={month} month={month} months={months} hrefs={Object.fromEntries(months.map((candidate) => [candidate, tabHref(tab, candidate)]))} />
          : <span className="month-menu"><span className="month-menu-current">{monthName(month)}</span></span>}
        <nav aria-label={`${product.name} views`} className="tabs">
          <ul>
            <li><Link href={tabHref('pages', month)} aria-current={tab === 'pages' ? 'page' : undefined}>Pages</Link></li>
            <li><Link href={tabHref('patterns', month)} aria-current={tab === 'patterns' ? 'page' : undefined}>Patterns</Link></li>
            <li><Link href={tabHref('flows', month)} aria-current={tab === 'flows' ? 'page' : undefined}>Flows</Link></li>
          </ul>
        </nav>
        {kind === 'website' && tab !== 'flows' ? (
          <DeviceSwitch current={device} hrefs={{ desktop: tabHref(tab, month, 'desktop'), mobile: tabHref(tab, month, 'mobile') }} />
        ) : null}
      </div>

      <div className={items.length > 0 ? 'product-body' : 'product-body product-body-flat'}>
        <aside className="product-side">
          {items.length > 0 ? <ItemTree label={treeLabel} items={items} selectedId={selectedId} hrefFor={itemHref} flat={tab === 'pages'} /> : null}
        </aside>
        <section className="product-pane">
          {items.length > 0 ? <ItemSelect label={treeLabel} items={items} selectedId={selectedId} hrefs={hrefs} /> : null}
          {children}
        </section>
      </div>
    </div>
  );
}
