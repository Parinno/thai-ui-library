// The three kinds of Product surface the gallery is organised by (GLOSSARY: Product Kind).
// Plain functions with no library access, so client components can use them too.
import type { Kind } from '../../src/library-query.mjs';
import type { Device } from './device-mode';

export type { Kind };

export const KINDS: Kind[] = ['website', 'web-app', 'mobile-app'];

export const kindLabel: Record<Kind, string> = {
  website: 'Website',
  'web-app': 'Web App',
  'mobile-app': 'Mobile App',
};

export function isKind(value: string | null | undefined): value is Kind {
  return KINDS.includes(value as Kind);
}

// The width choice (Narrow or Wide) belongs to Website only. A Web App is shown wide and a Mobile App narrow.
export function kindDevice(kind: Kind, asked: Device): Device {
  if (kind === 'web-app') return 'desktop';
  if (kind === 'mobile-app') return 'mobile';
  return asked;
}

