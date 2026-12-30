"use client";

import { useEffect, useRef, useState } from "react";
import { BookSpread, isSplitLayout, isSpreadLayout } from "./BookSpread";
import { RichText } from "./RichText";
import { ShippingNote } from "./ShippingNote";
import { TrackedLink } from "./TrackedLink";
import { track } from "@/lib/track";
import { bookCta, bookCtaLastPage, BOOK_CTA_NOTE } from "@/lib/bookCta";
import { HeroNameBox, useHeroName, useHeroText } from "./HeroName";
import type { BookSample } from "@/lib/bookSamples";
import type { LayoutType, TextPanelBg, TextStyle } from "@/lib/supabase/types";

interface Props {
  cover: React.ReactNode;
  samples: BookSample[];
  storyId: string;
  /** Unfilled: still has {{hero_name}}. */
  title: string;
  priceUsd: number;
  /** Story pages in the whole book, for "10 more scenes to go". */
  totalPages: number;
  createHref: string;
  layoutType: LayoutType;
  textStyle: TextStyle;
  textPanelBg: TextPanelBg;
}

/**
 * The cover with small sample spreads below it. Either opens a full-screen
 * reader showing the spreads as they print. With no samples it's just the cover.
 */
export function BookGallery(props: Props) {
  const { cover, samples, storyId } = props;
  const [page, setPage] = useState<number | null>(null);
  const frame = "relative block w-full aspect-square bg-brand-50 rounded-3xl overflow-hidden shadow-card-hover";

  if (samples.length === 0) {
    return <div className={frame} style={{ containerType: "size" }}>{cover}</div>;
  }

  const wide = isSpreadLayout(props.layoutType) || isSplitLayout(props.layoutType);
  return (
    // On short laptop screens the cover shrinks so the button below it stays visible.
    <div className="lg:mx-auto lg:max-w-[max(24rem,calc(100vh-15.5rem))]">
      <button type="button" onClick={() => setPage(0)} aria-label="Open the sample pages" className={frame} style={{ containerType: "size" }}>
        {cover}
      </button>
      {/* Below the cover, not on it: titles can sit at any edge. */}
      <button type="button" onClick={() => setPage(0)}
        className="mt-3 w-full rounded-2xl border-2 border-brand-500 px-4 py-3 text-base font-bold text-ink transition-colors hover:bg-brand-500 hover:text-white">
        Look inside the book
      </button>
      <div className="mt-3 grid grid-cols-4 gap-2 sm:gap-3">
        {samples.map((sample, i) => (
          <button
            key={sample.pageId}
            type="button"
            onClick={() => setPage(i)}
            aria-label={`Open sample page ${i + 1}`}
            className="overflow-hidden rounded-lg ring-1 ring-ink/15 transition hover:ring-2 hover:ring-brand-500"
            style={{ aspectRatio: wide ? "2 / 1" : "4 / 3" }}
          >
            <Spread sample={sample} {...props} />
          </button>
        ))}
      </div>
      {page !== null && <Reader {...props} storyId={storyId} wide={wide} page={page} onPage={setPage} onClose={() => setPage(null)} />}
    </div>
  );
}

function Spread({ sample, storyId, layoutType, textStyle, textPanelBg }: Pick<Props, "storyId" | "layoutType" | "textStyle" | "textPanelBg"> & { sample: BookSample }) {
  const fill = useHeroText();
  const { name, art, hasOtherArt, sampleNames } = useHeroName();
  const other = art === "girl" ? "boy" : "girl";
  const imageUrl = sample.images[art] ?? sample.images[other]!;
  const otherUrl = sample.images[other];
  return (
    <>
    {name && hasOtherArt && otherUrl && otherUrl !== imageUrl && <img src={otherUrl} alt="" aria-hidden className="hidden" />}
    <BookSpread
      image={{ context: "book_sample", storyId, alt: `A page from the book starring ${sampleNames[art]}` }}
      imageUrl={imageUrl}
      text={fill(sample.text)}
      textBgUrl={sample.textBgUrl}
      verticalAlign={sample.verticalAlign}
      textStyle={textStyle}
      textPanelBg={textPanelBg}
      layoutType={layoutType}
    />
    </>
  );
}

const SWIPE_PX = 40;

function Reader({ page, onPage, onClose, wide, ...book }: Props & {
  wide: boolean;
  page: number;
  onPage: (page: number) => void;
  onClose: () => void;
}) {
  const { samples, storyId, priceUsd, totalPages, createHref, textStyle } = book;
  const dialog = useRef<HTMLDialogElement>(null);
  const touchX = useRef<number | null>(null);
  const seen = useRef(new Set<number>());
  const sample = samples[page];
  const { name, art, sampleNames } = useHeroName();
  const fill = useHeroText();
  const title = fill(book.title);
  const last = page === samples.length - 1;
  const pagesLeft = totalPages - samples.length;
  // The bar opens on the price, then turns the reader's thoughts to their own
  // child. The price stays in view on every page.
  const message = last && pagesLeft > 0
    ? `${pagesLeft} more ${wide ? "scene" : "page"}${pagesLeft === 1 ? "" : "s"} to go${name ? `, all starring ${name}.` : ". Who\u2019s the star?"}`
    // The words are about their child by now, but the pictures aren't yet.
    : name ? `Add a photo to see ${name} in the pictures.`
    : page > 0 || last ? `This is ${sampleNames[art]}\u2019s story. Yours stars your child.` : null;

  // A native modal dialog keeps keyboard focus inside and closes on Escape.
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, []);

  useEffect(() => {
    if (seen.current.has(page)) return;
    seen.current.add(page);
    track("book_sample_viewed", { story_id: storyId, properties: { sample: page + 1, of: samples.length } });
  }, [page, samples.length, storyId]);

  function turn(direction: -1 | 1) {
    const next = page + direction;
    if (next >= 0 && next < samples.length) onPage(next);
  }

  const arrow = "flex h-11 w-11 items-center justify-center rounded-full bg-ink/10 pb-1 text-3xl leading-none text-ink transition-colors hover:bg-ink/20 disabled:opacity-30 disabled:hover:bg-ink/10";

  return (
    <dialog
      ref={dialog}
      aria-label={`Look inside ${title}`}
      onClose={onClose}
      onKeyDown={(e) => { if (e.target instanceof HTMLInputElement) return; if (e.key === "ArrowLeft") turn(-1); if (e.key === "ArrowRight") turn(1); }}
      className="m-0 h-[100dvh] max-h-none w-screen max-w-none bg-cream p-0 text-ink"
    >
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-ink/10 px-5 py-3 sm:px-8 [@media(max-height:500px)]:py-1">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-brand-600 [@media(max-height:500px)]:hidden">Sample pages</p>
            <h2 className="truncate font-display text-lg font-bold sm:text-2xl [@media(max-height:500px)]:text-base">{title}</h2>
          </div>
          <div className="ml-auto hidden w-80 shrink-0 sm:block"><HeroNameBox storyId={storyId} placement="reader" compact /></div>
          <button type="button" onClick={onClose} aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink/10 text-lg hover:bg-ink/20">✕</button>
        </header>
        <div className="shrink-0 border-b border-ink/10 px-4 py-2.5 sm:hidden"><HeroNameBox storyId={storyId} placement="reader_phone" compact /></div>

        <div
          className="min-h-0 flex-1 px-3 py-3 sm:px-8 sm:py-6 [@media(max-height:500px)]:py-2"
          onTouchStart={(e) => { touchX.current = e.touches.length === 1 ? e.touches[0].clientX : null; }}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const moved = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (Math.abs(moved) > SWIPE_PX) turn(moved < 0 ? 1 : -1);
          }}
        >
          {/* The spread is as large as this space allows at its printed shape. */}
          <div className="flex h-full flex-col items-center justify-center gap-5" style={{ containerType: "size" }}>
            <div
              className="shrink-0 overflow-hidden rounded-lg shadow-card-hover"
              style={{ aspectRatio: wide ? "2 / 1" : "4 / 3", width: `min(100cqw, ${wide ? 200 : 133.33}cqh)` }}
            >
              <Spread key={sample.pageId} sample={sample} {...book} />
            </div>
            <p className="hidden min-h-0 overflow-y-auto whitespace-pre-line px-3 text-center text-lg leading-snug max-sm:portrait:block" style={{ fontFamily: textStyle.fontFamily }}>
              <RichText text={fill(sample.text)} fontFamily={textStyle.fontFamily} />
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-center gap-4 pb-3 [@media(max-height:500px)]:pb-1">
          <button type="button" className={arrow} onClick={() => turn(-1)} disabled={page === 0} aria-label="Previous page"><span aria-hidden>‹</span></button>
          <span aria-live="polite" className="min-w-24 text-center text-sm font-medium">Page {page + 1} of {samples.length}</span>
          <button type="button" className={arrow} onClick={() => turn(1)} disabled={page === samples.length - 1} aria-label="Next page"><span aria-hidden>›</span></button>
        </div>

        <footer className="flex shrink-0 flex-col gap-2.5 border-t border-ink/10 bg-ink/5 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-8 [@media(max-height:500px)]:py-1.5">
          {/* Fixed height on phones, so the page above doesn't jump as the message changes. */}
          <div aria-live="polite" className="flex min-h-11 items-center justify-between gap-3 sm:min-h-0 sm:flex-col sm:items-start sm:justify-center sm:gap-0.5">
            {message && <p className="font-display text-base font-semibold leading-snug sm:text-xl [@media(max-height:500px)]:text-sm">{message}</p>}
            <p className={`flex shrink-0 items-baseline ${message ? "flex-col sm:flex-row sm:gap-1.5" : "gap-2"}`}>
              <span className={message ? "text-sm font-bold" : "font-display text-xl font-bold sm:text-2xl"}>${priceUsd}</span>
              <ShippingNote />
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-1.5 lg:flex-row-reverse lg:gap-5">
            <TrackedLink
              href={createHref}
              event="book_cta_clicked"
              storyId={storyId}
              placement={last ? "reader_last_page" : "reader"}
              className="w-full rounded-2xl bg-brand-500 px-5 py-3.5 text-center text-sm font-bold text-white transition-colors hover:bg-brand-600 sm:w-auto sm:min-w-72 sm:px-8 sm:text-base [@media(max-height:500px)]:py-2.5"
            >
              {last ? bookCtaLastPage(name) : bookCta(name)}
            </TrackedLink>
            <p className="text-xs text-ink/80 lg:text-sm [@media(max-height:500px)]:hidden">{BOOK_CTA_NOTE}</p>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
