'use client';

import { useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Stepping through a list of Screens, by arrow key or by the pager's arrows, without losing a press.
// Each press steps from the Screen the visitor is heading to, not the one still on screen: → then ←
// quickly ends where it started, → → goes two on. The newest step replaces one still loading, so the
// page shown always catches up with the last press. One chain is shared by the keys and the pager
// (it lives outside React because each Screen page mounts fresh). A step replaces the history entry
// instead of adding one, so the browser's Back returns to the list, not through every Screen seen.
type Chain = { list: string; target: number; hrefs: Set<string> };
let chain: Chain | null = null;

export function useScreenSteps(hrefs: string[], position: number) {
  const router = useRouter();
  const list = hrefs.join('\n');

  useEffect(() => {
    // This Screen has arrived. Close the chain if it was the goal, or if the visitor went somewhere
    // the chain never asked for (a section link, the browser's Back). A Screen on the way stays open.
    if (chain && (chain.list !== list || chain.target === position || !chain.hrefs.has(hrefs[position]))) chain = null;
  }, [list, hrefs, position]);

  return useCallback((direction: -1 | 1) => {
    const from = chain?.list === list ? chain.target : position;
    const target = Math.min(hrefs.length - 1, Math.max(0, from + direction));
    if (target === from) return false;
    const visited = chain?.list === list ? chain.hrefs : new Set([hrefs[position]]);
    visited.add(hrefs[target]);
    chain = { list, target, hrefs: visited };
    router.replace(hrefs[target]);
    return true;
  }, [router, list, hrefs, position]);
}

// The pager's arrows go through the same chain, so quick clicks add up like quick key presses.
// They stay real links: a modified click (new tab, new window) is left to the browser.
export function StepLink({ hrefs, position, direction, label, keys }: {
  hrefs: string[]; position: number; direction: -1 | 1; label: string; keys: string;
}) {
  const step = useScreenSteps(hrefs, position);
  const router = useRouter();
  const href = hrefs[position + direction];
  // A plain link, so fetch the neighbour ahead the way Next's Link would.
  useEffect(() => { router.prefetch(href); }, [router, href]);
  return (
    <a
      href={href}
      className="button button-quiet"
      aria-keyshortcuts={keys}
      rel={direction < 0 ? 'prev' : 'next'}
      aria-label={label}
      onClick={(event) => {
        if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        step(direction);
      }}
    >
      <span aria-hidden="true">{direction < 0 ? '←' : '→'}</span>
    </a>
  );
}
