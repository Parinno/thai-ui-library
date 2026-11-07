'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { withDevice, type Device } from '@/lib/device-mode';
import type { FlavorSummary } from '@/lib/flavor-previews';
import { count } from '@/lib/words';

export type FinderFlavor = Pick<FlavorSummary, 'id' | 'title' | 'thai' | 'screenCount' | 'isCaptureProblem'>;

// Matches the English name or the Thai name, ignoring case.
export function matchesFlavor(flavor: FinderFlavor, text: string) {
  const needle = text.trim().toLocaleLowerCase();
  if (!needle) return true;
  return flavor.title.toLocaleLowerCase().includes(needle) || (flavor.thai ?? '').toLocaleLowerCase().includes(needle);
}

// Narrows the page-type list as the visitor types. The text stays in the address (?q=),
// so Back and a shared link return to the same list. Without JavaScript the form submits ?q= instead.
// The cards are rendered on the server and passed in by page-type id.
export default function FlavorFinder({ flavors, cards, initialText, device }: {
  flavors: FinderFlavor[]; cards: Record<string, ReactNode>; initialText: string; device: Device;
}) {
  const [text, setText] = useState(initialText);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const statusId = useId();

  const shown = useMemo(() => flavors.filter((flavor) => matchesFlavor(flavor, text)), [flavors, text]);
  const patterns = shown.filter((flavor) => !flavor.isCaptureProblem);
  const problems = shown.filter((flavor) => flavor.isCaptureProblem);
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
      <form role="search" className="finder" action="/flavors" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor={inputId} className="finder-label">Find a page type</label>
        <div className="finder-row">
          <input
            ref={input}
            id={inputId}
            name="q"
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape' && text) { event.preventDefault(); clear(); } }}
            placeholder="e.g. fund list"
            autoComplete="off"
            aria-describedby={statusId}
          />
          {text ? <button type="button" className="button button-quiet" onClick={clear}>Clear</button> : null}
        </div>
        <p id={statusId} className="finder-status data" aria-live="polite">
          {text.trim()
            ? `${count(shown.length)} of ${count(flavors.length)} page types`
            : `${count(flavors.length)} page types`}
        </p>
      </form>

      {shown.length === 0 ? (
        <div className="empty finder-empty">
          <p>No page types match “{text.trim()}”</p>
          {suggestions.length > 0 ? (
            <div className="finder-suggestions">
              <p>Page types with the most Screens</p>
              <ul className="chip-list">
                {suggestions.map((flavor) => (
                  <li key={flavor.id}><Link href={withDevice(`/flavors/${flavor.id}`, device)} className="chip">{flavor.title}</Link></li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {patterns.length > 0 ? (
        <ul className="flavor-grid">
          {patterns.map((flavor) => <li key={flavor.id}>{cards[flavor.id]}</li>)}
        </ul>
      ) : null}

      {problems.length > 0 ? (
        <section className="flavor-problems" aria-labelledby="problems-title">
          <h2 id="problems-title">Capture problems</h2>
          <p>Pages where the capture got a block page or an empty page instead of the product’s own design.</p>
          <ul className="chip-list">
            {problems.map((flavor) => (
              <li key={flavor.id}>
                <Link href={withDevice(`/flavors/${flavor.id}`, device)} className="chip">
                  {flavor.title}<span className="chip-count">{count(flavor.screenCount)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
