import type { CoverLayout, TextStyle } from "@/lib/supabase/types";
import { parseRichLine, toRichRuns, wrapRichLine, type RichChar, type RichStyle } from "@kitabee/core";
import { textWidthEm } from "@/lib/fontWidths";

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
  /** For each line, its bold/italic/underlined pieces, or null when it is plain. */
  pieces: (TextPiece[] | null)[];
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

// The box is frosted glass: the picture behind it is blurred, then tinted white,
// so shapes and small details don't compete with the words.
export const TEXT_BOX_FILL = "rgba(255,255,255,0.65)";
/** Blur strength (standard deviation) as a share of the page height. */
export const TEXT_BOX_BLUR = 0.0137;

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

/** A stretch of one formatted line. x is the offset from the line's left edge. */
export type TextPiece = RichStyle & { text: string; x: number; width: number };

function measureChars(chars: RichChar[], fontFamily: string): number {
  return toRichRuns(chars).reduce((total, run) => total + textWidthEm(run.text, fontFamily, run.bold), 0);
}

// Story text: as few lines as the page width allows (that keeps the box
// short), then each paragraph is evened out across those lines, so the box is
// no wider than it needs to be and no single word is left on its own line.
// Explicit newlines are kept, as in wrapWords.
function wrapStoryText(text: string, fontFamily: string, maxEm: number): { lines: RichChar[][]; widestEm: number } {
  const measure = (line: RichChar[]) => measureChars(line, fontFamily);
  const lines: RichChar[][] = [];
  for (const para of text.split(/\n/)) {
    const chars = parseRichLine(para);
    let best = wrapRichLine(chars, (line) => measure(line) <= maxEm);
    if (best.length === 0) { lines.push([]); continue; }
    const count = best.length;
    let low = 0;
    let high = maxEm;
    for (let i = 0; count > 1 && i < 16; i++) {
      const mid = (low + high) / 2;
      const attempt = wrapRichLine(chars, (line) => measure(line) <= mid);
      if (attempt.length <= count && attempt.every((line) => measure(line) <= maxEm)) { best = attempt; high = mid; }
      else low = mid;
    }
    lines.push(...best);
  }
  return { lines, widestEm: Math.max(0, ...lines.map(measure)) };
}

// Null for a line with no formatting, which is drawn as one plain string.
function toPieces(line: RichChar[], fontFamily: string, fontSize: number): TextPiece[] | null {
  if (!line.some((c) => c.bold || c.italic || c.underline)) return null;
  let x = 0;
  return toRichRuns(line).map((run) => {
    const width = textWidthEm(run.text, fontFamily, run.bold) * fontSize;
    const piece = { ...run, x, width };
    x += width;
    return piece;
  });
}

// ── Page layouts ──────────────────────────────────────────────────────────────

function storyTextBase(text: string, style: TextStyle, width: number, height: number) {
  const fontSize = Math.round(height * (style.fontSizePct / 100));
  const lineHeight = Math.round(fontSize * 1.55);
  const paddingX = Math.round(width * 0.075); // text may use 85% of the page: words stay 12mm inside the trimmed edge
  const availableWidth = width - paddingX * 2;
  const { lines: richLines, widestEm } = wrapStoryText(text, style.fontFamily, availableWidth / fontSize);
  const lines = richLines.map((line) => line.map((c) => c.char).join(""));
  const pieces = richLines.map((line) => toPieces(line, style.fontFamily, fontSize));
  const textWidth = Math.min(availableWidth, Math.ceil(widestEm * fontSize));
  const anchor: Anchor = style.alignment === "left" ? "start" : style.alignment === "right" ? "end" : "middle";
  const x = style.alignment === "left" ? paddingX : style.alignment === "right" ? width - paddingX : width / 2;
  return { fontSize, lineHeight, paddingX, textWidth, lines, pieces, anchor, x, totalH: lines.length * lineHeight };
}

/** Text half of a full-spread page: text over the picture in a white box. */
export function spreadTextLayout(
  text: string, style: TextStyle, verticalAlign: VerticalAlign,
  width = PAGE_SIZE_PX, height = PAGE_SIZE_PX,
): TextLayout {
  const { fontSize, lineHeight, paddingX, textWidth, lines, pieces, anchor, x, totalH } = storyTextBase(text, style, width, height);
  // The box fits the text: widest line plus padding, whatever the line count.
  // Its edge sits 6% in from the top/bottom page edge, 9mm inside the trimmed edge.
  const padX = Math.round(width * 0.03); // the widest box stops 4.5% from each side, 6mm inside the trimmed edge
  const padY = Math.round(height * 0.03);
  const boxInset = Math.round(height * 0.06);
  const blockTop = verticalAlign === "top" ? boxInset + padY
    : verticalAlign === "center" ? Math.round((height - totalH) / 2)
    : height - boxInset - padY - totalH;
  const boxX = style.alignment === "left" ? paddingX - padX
    : style.alignment === "right" ? width - paddingX - textWidth - padX
    : Math.round(width / 2 - textWidth / 2) - padX;
  return {
    lines, pieces, fontFamily: style.fontFamily, fontSize, lineHeight, startY: blockTop + fontSize, x, anchor,
    color: style.color, italic: !!style.italic,
    box: style.textBoxBg === "none" ? null : {
      x: boxX, y: blockTop - padY,
      width: textWidth + padX * 2, height: totalH + padY * 2,
      radius: Math.round(width * 0.025),
    },
  };
}

/** Text page of a split layout: text on its own panel. Print draws no italics here. */
export function splitTextLayout(
  text: string, style: TextStyle, verticalAlign: VerticalAlign,
  width = PAGE_SIZE_PX, height = PAGE_SIZE_PX,
): TextLayout {
  const { fontSize, lineHeight, lines, pieces, anchor, x, totalH } = storyTextBase(text, style, width, height);
  const vMargin = Math.round(height * 0.06);
  const blockTop = verticalAlign === "top" ? vMargin
    : verticalAlign === "center" ? Math.round((height - totalH) / 2)
    : height - vMargin - totalH;
  return {
    lines, pieces, fontFamily: style.fontFamily, fontSize, lineHeight, startY: blockTop + fontSize, x, anchor,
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
    lines, pieces: lines.map(() => null), fontFamily: coverLayout.fontFamily, fontSize, lineHeight,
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

// ── Formatted pieces ──────────────────────────────────────────────────────────

const SLANT_DEG = 10;

export type PieceDrawing = {
  text: string;
  /** Exact width to space the letters to, so pieces meet without gaps. */
  length: number;
  transform: string;
  /** Use the font's own bold cut; when it has none, the outline thickens the letters instead. */
  bold: boolean;
  outline: number;
  underline: { x: number; y: number; width: number; height: number } | null;
};

/** Everything needed to draw one line's pieces; y is the line's baseline. */
export function drawPieces(layout: TextLayout, pieces: TextPiece[], y: number, hasBoldCut: boolean): PieceDrawing[] {
  const last = pieces[pieces.length - 1];
  const lineWidth = last.x + last.width;
  const left = layout.x - (layout.anchor === "middle" ? lineWidth / 2 : layout.anchor === "end" ? lineWidth : 0);
  const round = (n: number) => Math.round(n * 100) / 100;
  return pieces.map((piece) => {
    const lead = piece.text.length - piece.text.trimStart().length;
    const x = left + piece.x + textWidthEm(" ".repeat(lead), layout.fontFamily, piece.bold) * layout.fontSize;
    const text = piece.text.trim();
    return {
      text,
      length: round(textWidthEm(text, layout.fontFamily, piece.bold) * layout.fontSize),
      // Few story fonts have an italic, so italics are always the regular letters slanted.
      transform: `translate(${round(x)} ${y})${piece.italic ? ` skewX(-${SLANT_DEG})` : ""}`,
      bold: piece.bold,
      outline: piece.bold && !hasBoldCut ? round(layout.fontSize * 0.035) : 0,
      underline: piece.underline ? {
        x: round(left + piece.x), y: round(y + layout.fontSize * 0.12), width: round(piece.width), height: round(layout.fontSize * 0.055),
      } : null,
    };
  });
}
