import Link from 'next/link';
import { TreeIcon } from './icons';
import type { TreeItem } from '@/lib/item-tree';
import { count } from '@/lib/words';

// A tree of items with a Screen count on each row, connector lines and a selected state.
// Each row is a link that sets ?item=, so a selection can be shared and Back returns to the last one.
export default function ItemTree({ label, items, selectedId, hrefFor, flat = false }: {
  label: string; items: TreeItem[]; selectedId: string; hrefFor: (id: string) => string; flat?: boolean;
}) {
  return (
    <nav aria-label={label} className={flat ? 'item-tree item-tree-flat' : 'item-tree'}>
      <Level items={items} selectedId={selectedId} hrefFor={hrefFor} />
    </nav>
  );
}

function Level({ items, selectedId, hrefFor }: { items: TreeItem[]; selectedId: string; hrefFor: (id: string) => string }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item.id}>
          <Link href={hrefFor(item.id)} aria-current={item.id === selectedId ? 'true' : undefined} scroll={false}>
            {item.icon === 'group' ? null : <TreeIcon name={item.icon} />}
            <span className="item-tree-label" title={item.label}>{item.label}</span>
            {item.count !== undefined ? <span className="item-tree-count data">{count(item.count)}</span> : null}
          </Link>
          {item.children ? <Level items={item.children} selectedId={selectedId} hrefFor={hrefFor} /> : null}
        </li>
      ))}
    </ul>
  );
}
