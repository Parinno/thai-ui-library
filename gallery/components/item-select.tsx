'use client';

import { useRouter } from 'next/navigation';
import { everyItem, type TreeItem } from '@/lib/item-tree';
import { count } from '@/lib/words';

// On phones the sidebar is a select with the same items, children indented under their group.
export default function ItemSelect({ label, items, selectedId, hrefs }: {
  label: string; items: TreeItem[]; selectedId: string; hrefs: Record<string, string>;
}) {
  const router = useRouter();
  const depthOf = new Map(items.flatMap((item) => (item.children ?? []).map((child) => [child.id, 1] as const)));
  return (
    <label className="item-select">
      <span className="visually-hidden">{label}</span>
      <select value={selectedId} onChange={(event) => router.push(hrefs[event.target.value], { scroll: false })}>
        {everyItem(items).map((item) => (
          <option key={item.id} value={item.id}>{depthOf.has(item.id) ? '   ' : ''}{item.label}{item.count !== undefined ? ` (${count(item.count)})` : ''}</option>
        ))}
      </select>
    </label>
  );
}
