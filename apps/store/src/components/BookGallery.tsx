"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TrackedImage } from "./TrackedImage";
import { RichText } from "./RichText";
import { track } from "@/lib/track";
import type { BookSample } from "@/lib/bookSamples";

/**
 * The cover followed by a few finished pages, swipeable. Each page is the wide
 * picture with its story text underneath, because text printed on a spread is
 * too small to read at phone width. With no samples it is just the cover.
 */
export function BookGallery({ cover, samples, storyId, fontFamily }: {
  cover: React.ReactNode;
  samples: BookSample[];
  storyId: string;
  fontFamily: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const seen = useRef(new Set<number>());
  const [current, setCurrent] = useState(0);
  const [expanded, setExpanded] = useState<number | null>(null);
  const count = samples.length + 1;

  useEffect(() => {
    if (current === 0 || seen.current.has(current)) return;
    seen.current.add(current);
    track("book_sample_viewed", { story_id: storyId, properties: { sample: current, of: samples.length } });
  }, [current, samples.length, storyId]);

  useEffect(() => {
    if (expanded === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setExpanded(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  function slides() {
    return Array.from(scroller.current?.children ?? []) as HTMLElement[];
  }

  function onScroll() {
    const box = scroller.current;
    if (!box) return;
    // The last slide can't always reach the left edge, so the end counts as it.
    if (box.scrollLeft + box.clientWidth >= box.scrollWidth - 4) { setCurrent(count - 1); return; }
    const left = box.scrollLeft + (slides()[0]?.offsetLeft ?? 0);
    const distances = slides().map((slide) => Math.abs(slide.offsetLeft - left));
    setCurrent(distances.indexOf(Math.min(...distances)));
  }

  function goTo(index: number) {
    const target = slides()[index];
    const first = slides()[0];
    if (target && first) scroller.current?.scrollTo({ left: target.offsetLeft - first.offsetLeft, behavior: "smooth" });
  }

  const coverFrame = "relative aspect-square bg-brand-50 rounded-3xl overflow-hidden shadow-card-hover";
  if (samples.length === 0) {
    return <div className={coverFrame} style={{ containerType: "size" }}>{cover}</div>;
  }

  const open = expanded === null ? null : samples[expanded];

  return (
    <section aria-label="Look inside the book">
      <div className="relative">
        <div
          ref={scroller}
          onScroll={onScroll}
          tabIndex={0}
          aria-label="Book cover and sample pages"
          className="-mx-6 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-6 px-6 pb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:scroll-px-0 lg:px-0"
        >
          {/* Slightly narrower than the screen, so the next page peeks in. */}
          <div className={`${coverFrame} w-[88%] shrink-0 snap-start`} style={{ containerType: "size" }}>{cover}</div>
          {samples.map((sample, i) => (
            <figure
              key={sample.pageId}
              className="fs-keep-white flex aspect-square w-[88%] shrink-0 snap-start flex-col overflow-hidden rounded-3xl bg-white shadow-card-hover"
            >
              <button
                type="button"
                onClick={() => setExpanded(i)}
                aria-label={`Enlarge sample page ${i + 1}`}
                className="block aspect-[2/1] w-full shrink-0"
              >
                <TrackedImage
                  context="book_sample"
                  storyId={storyId}
                  src={sample.imageUrl}
                  alt={`A page from the book with ${sample.heroName} as the hero`}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </button>
              <figcaption className="flex min-h-0 flex-1 overflow-y-auto px-5 py-3 text-center text-[#1A1A1A]">
                <p className="m-auto whitespace-pre-line text-[15px] leading-snug sm:text-lg" style={{ fontFamily }}>
                  <RichText text={sample.text} fontFamily={fontFamily} />
                </p>
              </figcaption>
            </figure>
          ))}
        </div>
        {current > 0 && <Arrow side="left" onClick={() => goTo(current - 1)} />}
        {current < count - 1 && <Arrow side="right" onClick={() => goTo(current + 1)} />}
      </div>

      <div className="flex items-center justify-center">
        {Array.from({ length: count }, (_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => goTo(i)}
            aria-label={i === 0 ? "Show the cover" : `Show sample page ${i}`}
            aria-current={i === current}
            className="p-1.5"
          >
            <span className={`block h-2 rounded-full transition-all ${i === current ? "w-6 bg-brand-500" : "w-2 bg-ink/25"}`} />
          </button>
        ))}
      </div>
      <p className="mt-1 text-center text-xs text-ink/60">
        Sample pages. In yours, your child is the hero.
      </p>

      {/* Portal to <body>: glass surfaces trap position:fixed inside them. */}
      {open && createPortal(
        <div role="dialog" aria-modal="true" aria-label="Sample page" onClick={() => setExpanded(null)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4">
          <img src={open.imageUrl} alt={`A page from the book with ${open.heroName} as the hero`}
            className="max-h-[85vh] max-w-full rounded-xl" />
          <button type="button" autoFocus aria-label="Close" onClick={() => setExpanded(null)}
            className="absolute right-4 top-4 h-11 w-11 text-2xl text-white">✕</button>
        </div>,
        document.body,
      )}
    </section>
  );
}

function Arrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? "Previous page" : "Next page"}
      className={`fs-keep-white absolute top-[calc(50%-0.75rem)] hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white text-2xl leading-none text-[#1A1A1A] shadow-card-hover transition-transform hover:scale-105 lg:flex ${side === "left" ? "left-3" : "right-3"}`}
    >
      <span aria-hidden className="-mt-1">{side === "left" ? "‹" : "›"}</span>
    </button>
  );
}
