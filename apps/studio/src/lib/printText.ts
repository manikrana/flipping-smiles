import type { CoverLayout, TextStyle } from "@/lib/supabase/types";

// The one place that decides where story text sits on a page: line breaks,
// text size, line spacing, box position and box size.
//
// Print (lib/layout.ts) and every Studio preview (components/PrintText.tsx)
// draw from these same numbers. Never restate them in CSS in a preview: that
// is how the previews drifted from the printed book before.
//
// Browser-safe: no Node imports.

// Gelato productUid photobooks-hardcover_pf_200x200-mm-8x8-inch_... (lib/gelato.ts)
// Verified against Gelato's own downloaded print template for this exact productUid:
// 200mm trim, 3mm bleed/side -> 206mm content page, at 300 DPI (Gelato's recommended resolution).
export const PRINT_DPI = 300;
const PAGE_TRIM_MM = 200;
const PAGE_BLEED_MM = 3;
export const PAGE_SIZE_PX = Math.round(((PAGE_TRIM_MM + PAGE_BLEED_MM * 2) / 25.4) * PRINT_DPI); // 2433

export type VerticalAlign = "top" | "center" | "bottom";
type Anchor = "start" | "middle" | "end";

export type TextLayout = {
  lines: string[];
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  /** Baseline of the first line. */
  startY: number;
  x: number;
  anchor: Anchor;
  color: string;
  italic: boolean;
  /** White box behind the text; null when the style has none. */
  box: { x: number; y: number; width: number; height: number; radius: number } | null;
};

export const TEXT_BOX_FILL = "rgba(255,255,255,0.55)";

// ── Line breaking ─────────────────────────────────────────────────────────────

function wrapParagraph(paragraph: string, charsPerLine: number): string[] {
  const words = paragraph.split(/[ \t]+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!word) continue;
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= charsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Respects explicit newlines (each \n starts a new line, \n\n adds a blank
// spacer line between paragraphs) before word-wrapping each paragraph --
// mirrors composite.ts's wrapLines exactly. The previous version
// (`text.split(/\s+/)`) collapsed ALL whitespace including newlines, so any
// deliberate paragraph break an author put in a page's text was silently
// destroyed in the actual printed PDF.
export function wrapWords(text: string, charsPerLine: number): string[] {
  const result: string[] = [];
  for (const para of text.split(/\n/)) {
    const trimmed = para.trim();
    if (!trimmed) result.push("");
    else result.push(...wrapParagraph(trimmed, charsPerLine));
  }
  return result;
}

// ── Page layouts ──────────────────────────────────────────────────────────────

function storyTextBase(text: string, style: TextStyle, width: number, height: number) {
  const fontSize = Math.round(height * (style.fontSizePct / 100));
  const lineHeight = Math.round(fontSize * 1.55);
  const paddingX = Math.round(width * 0.1);
  const availableWidth = width - paddingX * 2;
  const lines = wrapWords(text, Math.floor(availableWidth / (fontSize * 0.58)));
  const anchor: Anchor = style.alignment === "left" ? "start" : style.alignment === "right" ? "end" : "middle";
  const x = style.alignment === "left" ? paddingX : style.alignment === "right" ? width - paddingX : width / 2;
  return { fontSize, lineHeight, paddingX, availableWidth, lines, anchor, x, totalH: lines.length * lineHeight };
}

/** Text half of a full-spread page: text over the picture in a white box. */
export function spreadTextLayout(
  text: string, style: TextStyle, verticalAlign: VerticalAlign,
  width = PAGE_SIZE_PX, height = PAGE_SIZE_PX,
): TextLayout {
  const { fontSize, lineHeight, paddingX, availableWidth, lines, anchor, x, totalH } = storyTextBase(text, style, width, height);
  // The box edge sits 8% in from the top/bottom page edge.
  const padX = Math.round(width * 0.04);
  const padY = Math.round(height * 0.03);
  const boxInset = Math.round(height * 0.08);
  const blockTop = verticalAlign === "top" ? boxInset + padY
    : verticalAlign === "center" ? Math.round((height - totalH) / 2)
    : height - boxInset - padY - totalH;
  const boxX = style.alignment === "left" ? paddingX - padX
    : style.alignment === "right" ? width - paddingX - Math.round(availableWidth * 0.9) - padX
    : Math.round(width / 2 - availableWidth / 2) - padX;
  return {
    lines, fontFamily: style.fontFamily, fontSize, lineHeight, startY: blockTop + fontSize, x, anchor,
    color: style.color, italic: !!style.italic,
    box: style.textBoxBg === "none" ? null : {
      x: boxX, y: blockTop - padY,
      width: availableWidth + padX * 2, height: totalH + padY * 2,
      radius: Math.round(width * 0.025),
    },
  };
}

/** Text page of a split layout: text on its own panel. Print draws no italics here. */
export function splitTextLayout(
  text: string, style: TextStyle, verticalAlign: VerticalAlign,
  width = PAGE_SIZE_PX, height = PAGE_SIZE_PX,
): TextLayout {
  const { fontSize, lineHeight, lines, anchor, x, totalH } = storyTextBase(text, style, width, height);
  const vMargin = Math.round(height * 0.06);
  const blockTop = verticalAlign === "top" ? vMargin
    : verticalAlign === "center" ? Math.round((height - totalH) / 2)
    : height - vMargin - totalH;
  return {
    lines, fontFamily: style.fontFamily, fontSize, lineHeight, startY: blockTop + fontSize, x, anchor,
    color: style.color, italic: false, box: null,
  };
}

function centeredLayout(
  text: string, coverLayout: Pick<CoverLayout, "fontFamily">, width: number, height: number,
  o: { size: number; leading: number; charWidth: number; color: string; italic: boolean },
): TextLayout {
  const fontSize = Math.round(height * o.size);
  const lineHeight = Math.round(fontSize * o.leading);
  const lines = wrapWords(text, Math.floor((width * 0.8) / (fontSize * o.charWidth)));
  return {
    lines, fontFamily: coverLayout.fontFamily, fontSize, lineHeight,
    startY: (height - lines.length * lineHeight) / 2 + fontSize,
    x: width / 2, anchor: "middle", color: o.color, italic: o.italic, box: null,
  };
}

export const TITLE_PAGE_BG = "#ffffff";
export function titlePageLayout(title: string, coverLayout: Pick<CoverLayout, "fontFamily">, width = PAGE_SIZE_PX, height = PAGE_SIZE_PX) {
  return centeredLayout(title, coverLayout, width, height, { size: 0.07, leading: 1.3, charWidth: 0.58, color: "#1c1c1e", italic: false });
}

export const DEDICATION_PAGE_BG = "#fffbeb";
export function dedicationPageLayout(text: string, coverLayout: Pick<CoverLayout, "fontFamily">, width = PAGE_SIZE_PX, height = PAGE_SIZE_PX) {
  return centeredLayout(text, coverLayout, width, height, { size: 0.028, leading: 1.6, charWidth: 0.5, color: "#4b5563", italic: true });
}
