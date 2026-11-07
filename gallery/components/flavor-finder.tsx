'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import ScreenImage from './screen-image';
import { count, screensLabel } from '@/lib/words';

export type FinderFlavor = {
  id: string;
  title: string;
  thai: string | null;
  screenCount: number;
  preview: { src: string; width: number; height: number; isCropped: boolean; position: string } | null;
};

// Matches the English name or the Thai name, ignoring case.
export function matchesFlavor(flavor: FinderFlavor, text: string) {
  const needle = text.trim().toLocaleLowerCase();
  if (!needle) return true;
  return flavor.title.toLocaleLowerCase().includes(needle) || (flavor.thai ?? '').toLocaleLowerCase().includes(needle);
}

// Narrows the page-type list as the visitor types. The text stays in the address (?q=),
// so Back and a shared link return to the same list. Without JavaScript the form submits ?q= instead.
export default function FlavorFinder({ flavors, initialText, previewAspectRatio }: {
  flavors: FinderFlavor[]; initialText: string; previewAspectRatio: string;
}) {
  const [text, setText] = useState(initialText);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const statusId = useId();

  const shown = useMemo(() => flavors.filter((flavor) => matchesFlavor(flavor, text)), [flavors, text]);
  const withSeveralScreens = shown.filter((flavor) => flavor.screenCount >= 2);
  const withOneScreen = shown.filter((flavor) => flavor.screenCount < 2);
  const suggestions = flavors.filter((flavor) => flavor.screenCount >= 2).slice(0, 5);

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
        <p id={statusId} className="finder-status" aria-live="polite">
          {text.trim()
            ? `${count(shown.length)} of ${count(flavors.length)} page types`
            : `${count(flavors.length)} page types`}
        </p>
      </form>

      {shown.length === 0 ? (
        <div className="empty finder-empty">
          <p>No page types match “{text.trim()}”</p>
          <button type="button" className="button button-quiet" onClick={clear}>Clear search</button>
          {suggestions.length > 0 ? (
            <div className="finder-suggestions">
              <p>Page types with the most Screens</p>
              <ul className="chip-list">
                {suggestions.map((flavor) => (
                  <li key={flavor.id}><Link href={`/flavors/${flavor.id}`} className="chip">{flavor.title}</Link></li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {withSeveralScreens.length > 0 ? (
        <ul className="flavor-grid">
          {withSeveralScreens.map((flavor) => (
            <li key={flavor.id}>
              <Link href={`/flavors/${flavor.id}`} className="flavor-card">
                {flavor.preview ? (
                  <span className={`flavor-card-preview${flavor.preview.isCropped ? ' is-cropped' : ''}`} style={{ aspectRatio: previewAspectRatio }}>
                    <ScreenImage src={flavor.preview.src} alt="" width={flavor.preview.width} height={flavor.preview.height} style={{ objectPosition: flavor.preview.position }} loading="lazy" decoding="async" />
                  </span>
                ) : null}
                <span className="flavor-card-body">
                  <span className="flavor-card-title">{flavor.title}</span>
                  <span className="flavor-card-count">{screensLabel(flavor.screenCount)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {withOneScreen.length > 0 ? (
        <section className="flavor-single" aria-labelledby="single-title">
          <h2 id="single-title">Page types with 1 Screen</h2>
          <ul className="flavor-list">
            {withOneScreen.map((flavor) => (
              <li key={flavor.id}>
                <Link href={`/flavors/${flavor.id}`}>
                  <span>{flavor.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
