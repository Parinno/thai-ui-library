'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { flavorHref } from '@/lib/links';
import type { Kind } from '@/lib/product-kinds';
import type { FlavorSummary } from '@/lib/flavor-previews';
import { groupPageTypes } from '@/lib/page-type-groups';
import { count, sectionsLabel } from '@/lib/words';

export type FinderFlavor = Pick<FlavorSummary, 'id' | 'title' | 'thai' | 'sectionCount' | 'isCaptureProblem'>;

// Matches the English name or the Thai name, ignoring case.
export function matchesFlavor(flavor: FinderFlavor, text: string) {
  const needle = text.trim().toLocaleLowerCase();
  if (!needle) return true;
  return flavor.title.toLocaleLowerCase().includes(needle) || (flavor.thai ?? '').toLocaleLowerCase().includes(needle);
}

// The patterns gathered by task, with a row of links to each task, narrowed as the visitor types. The text stays in the address (?q=),
// so Back and a shared link return to the same list. Without JavaScript the form submits ?q= instead.
// The cards are rendered on the server and passed in by page-type id.
export default function FlavorFinder({ title, productKind, flavors, cards, initialText }: {
  title: string; productKind: Kind; flavors: FinderFlavor[]; cards: Record<string, ReactNode>; initialText: string;
}) {
  const [text, setText] = useState(initialText);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const statusId = useId();

  const shown = useMemo(() => flavors.filter((flavor) => matchesFlavor(flavor, text)), [flavors, text]);
  const patterns = shown.filter((flavor) => !flavor.isCaptureProblem);
  const problems = shown.filter((flavor) => flavor.isCaptureProblem);
  const groups = groupPageTypes(patterns);
  const suggestions = flavors.filter((flavor) => !flavor.isCaptureProblem).slice(0, 5);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (text.trim()) url.searchParams.set('q', text.trim());
    else url.searchParams.delete('q');
    window.history.replaceState(window.history.state, '', url);
  }, [text]);

  function clear() {
    setText('');
    input.current?.focus();
  }

  return (
    <>
      <header className="page-head catalogue-head">
        <h1>{title}</h1>
        <p className="catalogue-description">Compare how different products design the same part of a page, from navigation to forms.</p>
        <p id={statusId} className="finder-status data" aria-live="polite">
          {text.trim() ? `${count(shown.length)} of ` : null}
          {count(flavors.length)} {flavors.length === 1 ? 'pattern' : 'patterns'}
        </p>
      </header>
      <form role="search" className="finder" action={`/${productKind}/patterns`} onSubmit={(event) => event.preventDefault()}>
        <label htmlFor={inputId} className="visually-hidden">Find a pattern</label>
        <div className="finder-row">
          <input
            ref={input}
            id={inputId}
            name="q"
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape' && text) { event.preventDefault(); clear(); } }}
            placeholder="Find a pattern"
            autoComplete="off"
            aria-describedby={statusId}
          />
          {text ? <button type="button" className="button button-quiet" onClick={clear}>Clear</button> : null}
        </div>
      </form>

      {shown.length === 0 ? (
        <div className="empty finder-empty">
          <p>No patterns match “{text.trim()}”</p>
          {suggestions.length > 0 ? (
            <div className="finder-suggestions">
              <p>Patterns with the most Sections</p>
              <ul className="chip-list">
                {suggestions.map((flavor) => (
                  <li key={flavor.id}><Link href={flavorHref(productKind, flavor.id)} className="chip">{flavor.title}</Link></li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {groups.length > 1 ? (
        <nav className="jump-row" aria-label="Tasks">
          <ul className="filter-options">
            {groups.map((group) => (
              <li key={group.id}>
                <a href={`#${group.id}`} className="filter-option">
                  {group.title}<span className="filter-count">{count(group.flavors.length)}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}

      {groups.map((group) => (
        <section key={group.id} id={group.id} className="page-type-group" aria-labelledby={`${group.id}-title`}>
          <div className="section-head">
            <h2 id={`${group.id}-title`}>{group.title}</h2>
            <span className="data">
              {count(group.flavors.length)} {group.flavors.length === 1 ? 'pattern' : 'patterns'} · {sectionsLabel(group.flavors.reduce((sum, flavor) => sum + flavor.sectionCount, 0))}
            </span>
          </div>
          <ul className="flavor-grid">
            {group.flavors.map((flavor) => <li key={flavor.id}>{cards[flavor.id]}</li>)}
          </ul>
        </section>
      ))}

      {problems.length > 0 ? (
        <section className="flavor-problems" aria-labelledby="problems-title">
          <h2 id="problems-title">Capture problems</h2>
          <p>Pages where the capture got an empty page instead of the product’s own design.</p>
          <ul className="chip-list">
            {problems.map((flavor) => (
              <li key={flavor.id}>
                <Link href={flavorHref(productKind, flavor.id)} className="chip">
                  {flavor.title}<span className="chip-count">{count(flavor.sectionCount)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
