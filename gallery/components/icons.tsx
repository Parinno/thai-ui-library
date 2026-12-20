import type { Kind } from '@/lib/product-kinds';

// Small line icons, drawn in the current text colour. Decorative: the label next to each says what it is.
function Icon({ size = 24, children }: { size?: number; children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export function ArrowRightIcon() {
  return <Icon size={20}><path d="M4 12h16m-7-7 7 7-7 7" /></Icon>;
}

export function KindIcon({ kind }: { kind: Kind }) {
  if (kind === 'mobile-app') return <Icon><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 18h2" /></Icon>;
  if (kind === 'web-app') return <Icon><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M9 20h6M12 16v4" /></Icon>;
  return <Icon><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9S14.5 18.5 12 21c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3z" /></Icon>;
}

export type TreeIconName = 'group' | 'page' | 'page-type' | 'flow';

export function TreeIcon({ name }: { name: TreeIconName }) {
  if (name === 'group') return <Icon size={18}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></Icon>;
  if (name === 'page') return <Icon size={18}><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4M10 12h5M10 16h5" /></Icon>;
  if (name === 'flow') return <Icon size={18}><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="12" r="2" /><path d="M6 8v8M8 6h4a4 4 0 0 1 4 4v0M8 18h4a4 4 0 0 0 4-4v0" /></Icon>;
  return <Icon size={18}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 10h16M10 10v10" /></Icon>;
}
