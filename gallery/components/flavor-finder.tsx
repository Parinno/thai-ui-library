'use client';

import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import ScreenImage from './screen-image';

export type FinderFlavor = {
  id: string;
  title: string;
  english: string | null;
  screenCount: number;
  preview: { src: string; width: number; height: number; isCropped: boolean; position: string } | null;
};

// Thai names match as typed; English names ignore case.
export function matchesFlavor(flavor: FinderFlavor, text: string) {
  const needle = text.trim().toLocaleLowerCase();
  if (!needle) return true;
  return flavor.title.toLocaleLowerCase().includes(needle) || (flavor.english ?? '').toLocaleLowerCase().includes(needle);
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
        <label htmlFor={inputId} className="finder-label">ค้นหาประเภทหน้า</label>
        <div className="finder-row">
          <input
            ref={input}
            id={inputId}
            name="q"
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape' && text) { event.preventDefault(); clear(); } }}
            placeholder="เช่น หน้ารายการกองทุน หรือ fund list"
            autoComplete="off"
            aria-describedby={statusId}
          />
          {text ? <button type="button" className="button button-quiet" onClick={clear}>ล้าง</button> : null}
        </div>
        <p id={statusId} className="finder-status" aria-live="polite">
          {text.trim()
            ? `พบ ${shown.length.toLocaleString('th-TH')} จาก ${flavors.length.toLocaleString('th-TH')} ประเภท`
            : `${flavors.length.toLocaleString('th-TH')} ประเภท`}
        </p>
      </form>

      {shown.length === 0 ? (
        <div className="empty finder-empty">
          <p>ไม่พบประเภทหน้าที่ตรงกับ “{text.trim()}”</p>
          <button type="button" className="button button-quiet" onClick={clear}>ล้างคำค้น</button>
          {suggestions.length > 0 ? (
            <div className="finder-suggestions">
              <p>ประเภทที่มีหน้าจอมากที่สุด</p>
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
                  {flavor.english ? <span className="flavor-card-alt" lang="en">{flavor.english}</span> : null}
                  <span className="flavor-card-count">{flavor.screenCount.toLocaleString('th-TH')} หน้าจอ</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {withOneScreen.length > 0 ? (
        <section className="flavor-single" aria-labelledby="single-title">
          <h2 id="single-title">ประเภทที่มี 1 หน้าจอ</h2>
          <ul className="flavor-list">
            {withOneScreen.map((flavor) => (
              <li key={flavor.id}>
                <Link href={`/flavors/${flavor.id}`}>
                  <span>{flavor.title}</span>
                  {flavor.english ? <span className="flavor-card-alt" lang="en">{flavor.english}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
