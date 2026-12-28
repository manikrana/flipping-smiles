import {
  PAGE_SIZE_PX, TEXT_BOX_FILL, TEXT_BOX_BLUR, TITLE_PAGE_BG, DEDICATION_PAGE_BG,
  spreadTextLayout, splitTextLayout, titlePageLayout, dedicationPageLayout, drawPieces,
  type TextLayout, type VerticalAlign,
} from "@/lib/printText";
import { storyBoldWeight } from "@kitabee/core";
import { boldCut } from "@/lib/fontWidths";
import { DEFAULT_COVER_LAYOUT, type CoverLayout, type TextStyle } from "@/lib/supabase/types";

// Draws page text in the browser from the same numbers print uses
// (lib/printText.ts). Each overlay fills its nearest positioned parent, which
// must be exactly one page (not the whole spread), and scales with it.

function PrintTextLayer({ layout }: { layout: TextLayout }) {
  const { lines, box } = layout;
  const pct = (n: number) => `${(n / PAGE_SIZE_PX) * 100}%`;
  return (
    <>
      {/* Blurred picture behind the box; its own size container, so the blur scales with the page. */}
      {box && (
        <div className="pointer-events-none absolute inset-0" style={{ containerType: "size" }}>
          <div
            className="absolute"
            style={{
              left: pct(box.x), top: pct(box.y), width: pct(box.width), height: pct(box.height),
              borderRadius: `${(box.radius / PAGE_SIZE_PX) * 100}cqh`,
              backdropFilter: `blur(${TEXT_BOX_BLUR * 100}cqh)`, WebkitBackdropFilter: `blur(${TEXT_BOX_BLUR * 100}cqh)`,
            }}
          />
        </div>
      )}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox={`0 0 ${PAGE_SIZE_PX} ${PAGE_SIZE_PX}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={lines.join(" ")}
      >
        {box && <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={box.radius} ry={box.radius} fill={TEXT_BOX_FILL} />}
        <g
          fill={layout.color}
          textAnchor={layout.anchor}
          fontSize={layout.fontSize}
          fontStyle={layout.italic ? "italic" : "normal"}
          // Print has only the real font file: with no italic cut it prints
          // upright, so the browser must not fake a slant or a bold here.
          // Ligatures are off because print breaks them up (see
          // neutralizeBrokenLigatures in lib/composite.ts).
          style={{ fontFamily: layout.fontFamily, fontWeight: 400, fontSynthesis: "none", fontVariantLigatures: "none", letterSpacing: "normal" }}
        >
          {lines.map((line, i) => {
            const y = Math.round(layout.startY + i * layout.lineHeight);
            const pieces = layout.pieces[i];
            if (!pieces) return <text key={i} x={layout.x} y={y}>{line}</text>;
            const hasBoldCut = !!boldCut(layout.fontFamily);
            return drawPieces(layout, pieces, y, hasBoldCut).map((p, j) => (
              <g key={`${i}-${j}`}>
                <text
                  textAnchor="start" transform={p.transform} textLength={p.length}
                  stroke={p.outline ? layout.color : undefined} strokeWidth={p.outline || undefined}
                  style={p.bold && hasBoldCut ? { fontWeight: storyBoldWeight(layout.fontFamily) } : undefined}
                >
                  {p.text}
                </text>
                {p.underline && <rect {...p.underline} />}
              </g>
            ));
          })}
        </g>
      </svg>
    </>
  );
}

export function PrintSpreadText({ text, textStyle, verticalAlign }: {
  text: string; textStyle: TextStyle; verticalAlign: VerticalAlign | null | undefined;
}) {
  return <PrintTextLayer layout={spreadTextLayout(text, textStyle, verticalAlign ?? "bottom")} />;
}

export function PrintSplitText({ text, textStyle, verticalAlign }: {
  text: string; textStyle: TextStyle; verticalAlign: VerticalAlign | null | undefined;
}) {
  return <PrintTextLayer layout={splitTextLayout(text, textStyle, verticalAlign ?? "bottom")} />;
}

export function PrintTitlePage({ title, coverLayout }: { title: string; coverLayout: CoverLayout | null }) {
  return (
    <div className="relative h-full w-full" style={{ backgroundColor: TITLE_PAGE_BG }}>
      <PrintTextLayer layout={titlePageLayout(title, coverLayout ?? DEFAULT_COVER_LAYOUT)} />
    </div>
  );
}

export function PrintDedicationPage({ text, coverLayout }: { text: string; coverLayout: CoverLayout | null }) {
  return (
    <div className="relative h-full w-full" style={{ backgroundColor: DEDICATION_PAGE_BG }}>
      <PrintTextLayer layout={dedicationPageLayout(text, coverLayout ?? DEFAULT_COVER_LAYOUT)} />
    </div>
  );
}
