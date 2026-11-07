// The items on a Product page's sidebar: patterns gathered into groups, or Flows. Each has a Section
// count where it means something; a group's count is its patterns' together. The address picks one with ?item=.
import type { TreeIconName } from '@/components/icons';

export type TreeItem = { id: string; label: string; count?: number; icon: TreeIconName; children?: TreeItem[] };

export function everyItem(items: TreeItem[]): TreeItem[] {
  return items.flatMap((item) => [item, ...everyItem(item.children ?? [])]);
}

// The item the address names, or the first one when it names none (or one that is not there).
export function selectedItem(items: TreeItem[], asked: string | undefined) {
  const all = everyItem(items);
  return all.find((item) => item.id === asked) ?? all[0];
}
