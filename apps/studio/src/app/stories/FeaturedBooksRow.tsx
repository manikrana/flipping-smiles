import { getFeaturedBookTitleLayout } from "@/lib/featuredBookTitle";

// Shared by every "show the real back cover" preview surface (CoverEditor,
// PreviewPanel, OrderBookPreview, BackCoverPanel) so the "Have you read?"
// thumbnail row looks and sizes the same everywhere, matching the real print
// layout in lib/layout.ts's renderCoverSpread (square front-cover crops
// with titles drawn over the artwork). Render
// inside a container with `containerType: "size"` set so the cqh units below
// resolve against that container's own box, not the page -- every real
// container this renders in (a back-cover content panel) is close enough to
// square that cqh doubles as a stand-in for cqw here.

export type FeaturedBook = { title: string; coverUrl: string | null };

// Capped at 20cqh to match lib/layout.ts's renderCoverSpread (thumbSize capped
// at 20% of the back panel's height) -- keeping the two in proportional sync
// also keeps the panel short enough to never collide with the QR footer
// beneath it (see BackCoverOverlay.tsx).
const MAX_THUMB_CQH = 20;
const GAP_CQH = 5; // print: a quarter of the largest thumbnail

// Same fit rule as print: the row may take up to 90% of the panel.
export function featuredThumbCqh(count: number): number {
  const n = Math.min(count, 4);
  return Math.min(MAX_THUMB_CQH, (90 - GAP_CQH * (n - 1)) / n);
}

export function FeaturedBooksRow({ books, fontFamily }: { books: FeaturedBook[]; fontFamily: string }) {
  const shown = books.slice(0, 4);
  const thumbCqh = featuredThumbCqh(shown.length);

  return (
    <div className="flex justify-center items-start" style={{ gap: `${GAP_CQH}cqh` }}>
      {shown.map((book, i) => {
        const { lines, fontSize, lineHeight, firstBaseline, shadeTop } = getFeaturedBookTitleLayout(book.title);
        return (
          <div key={i} className="relative rounded-md overflow-hidden shrink-0 bg-white/40" style={{ width: `${thumbCqh}cqh`, aspectRatio: "1/1" }}>
            {book.coverUrl && (
              <img
                src={book.coverUrl}
                alt=""
                className="w-full h-full object-cover"
                style={{ objectPosition: "right center", transform: "scale(1.13)", transformOrigin: "right center" }}
              />
            )}
            {lines.length > 0 && (
              <svg
                className="absolute inset-0 h-full w-full"
                style={{ background: `linear-gradient(transparent ${shadeTop}%, rgba(0,0,0,0.82))` }}
                viewBox="0 0 100 100"
                role="img"
                aria-label={lines.join(" ")}
              >
                <text x="50" textAnchor="middle" fill="white" fontFamily={fontFamily} fontSize={fontSize}>
                  {lines.map((line, index) => (
                    <tspan key={index} x="50" y={firstBaseline + index * lineHeight}>{line}</tspan>
                  ))}
                </text>
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
}
