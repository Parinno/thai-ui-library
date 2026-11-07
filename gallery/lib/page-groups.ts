// A captured page is cut into Screens (sections). Lists show one card per page, with its sections in
// order; the Screen page steps through the same order. Lists hold one device, but grouping still keys
// by device so a page's desktop and mobile captures never merge.
import type { SectionResult } from '../../src/library-query.mjs';
import { ACCESS, query } from './library';

import type { Device } from './device-mode';
export type PageGroup = { key: string; screens: SectionResult[] };
export type DeviceGroups = { device: Device; pages: PageGroup[] };

const deviceOrder: Device[] = ['desktop', 'mobile'];

function pageKey(screen: SectionResult) {
  const { pagePath } = query.getSectionSource({ access: ACCESS, id: screen.id });
  return `${screen.viewport}|${screen.product}|${pagePath}`;
}

export function groupByPage(screens: SectionResult[]): DeviceGroups[] {
  return deviceOrder
    .map((device) => {
      const pages = new Map<string, SectionResult[]>();
      for (const screen of screens.filter((candidate) => candidate.viewport === device)) {
        const key = pageKey(screen);
        pages.set(key, [...(pages.get(key) ?? []), screen]);
      }
      const sectionOf = (screen: SectionResult) => query.getSectionSource({ access: ACCESS, id: screen.id }).section;
      return {
        device,
        pages: [...pages].map(([key, group]) => ({ key, screens: group.sort((a, b) => sectionOf(a) - sectionOf(b)) })),
      };
    })
    .filter((group) => group.pages.length > 0);
}

// The same Screens in reading order: page, then section.
export function inPageOrder(screens: SectionResult[]) {
  return groupByPage(screens).flatMap((group) => group.pages.flatMap((page) => page.screens));
}

// How many captured pages these Screens were cut from: the number of cards a grid of them shows.
export function pageCount(screens: SectionResult[]) {
  return groupByPage(screens).reduce((sum, group) => sum + group.pages.length, 0);
}
