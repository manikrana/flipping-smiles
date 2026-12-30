// The dedication page and the title page that face each other at the front of
// every book. Print, Studio's previews and the Store's checkout all draw from
// these numbers, so what a parent sees while typing is what gets printed.
//
// Browser-safe: no Node imports.

/** One printed page: 200mm plus 3mm bleed on each side, at 300 DPI. */
export const FRONT_PAGE_PX = 2433;

export type FrontPageLayout = {
  lines: string[];
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  /** Baseline of the first line. */
  startY: number;
  /** Lines are centred on this. */
  x: number;
  color: string;
  italic: boolean;
};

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

function centredPage(
  text: string, fontFamily: string, width: number, height: number,
  o: { size: number; leading: number; charWidth: number; color: string; italic: boolean },
): FrontPageLayout {
  const fontSize = Math.round(height * o.size);
  const lineHeight = Math.round(fontSize * o.leading);
  const lines = wrapWords(text, Math.floor((width * 0.8) / (fontSize * o.charWidth)));
  return {
    lines, fontFamily, fontSize, lineHeight,
    startY: (height - lines.length * lineHeight) / 2 + fontSize,
    x: width / 2, color: o.color, italic: o.italic,
  };
}

export const TITLE_PAGE_BG = "#ffffff";
export function titlePage(title: string, fontFamily: string, width = FRONT_PAGE_PX, height = FRONT_PAGE_PX): FrontPageLayout {
  return centredPage(title, fontFamily, width, height, { size: 0.07, leading: 1.3, charWidth: 0.58, color: "#1c1c1e", italic: false });
}

export const DEDICATION_PAGE_BG = "#fffbeb";
export function dedicationPage(text: string, fontFamily: string, width = FRONT_PAGE_PX, height = FRONT_PAGE_PX): FrontPageLayout {
  // Capitals are much wider than the average letter: a line of them would run
  // off the page at the normal line length.
  const letters = text.replace(/[^\p{L}]/gu, "");
  const mostlyCapitals = letters.replace(/[^\p{Lu}]/gu, "").length > letters.length / 2;
  return centredPage(text, fontFamily, width, height, { size: 0.028, leading: 1.6, charWidth: mostlyCapitals ? 0.74 : 0.5, color: "#4b5563", italic: true });
}

// ── A customer's own dedication (optional extra at checkout) ──────────────────

export const DEDICATION_PRICE_CENTS = 299;
export const DEDICATION_MAX_CHARS = 200;
export const DEDICATION_MAX_LINES = 8;

// What every story font can print: English and Western European letters, digits
// and punctuation. Print silently drops anything else, emoji included.
const UNPRINTABLE = /[^\n\x20-\x7E\u00A1-\u00AC\u00AE-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2026]/gu;

/** Tidies what was typed, and says what is wrong with it if it can't be printed. */
export function checkDedication(input: string): { text: string; error: string | null } {
  const text = input.normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\t\u00A0]/g, " ")
    .split("\n").map((line) => line.trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) return { text, error: "Write your dedication first." };
  const unprintable = [...new Set(text.match(UNPRINTABLE) ?? [])].filter((c) => !/[\u200D\uFE0F]/.test(c));
  if (unprintable.length) return { text, error: `We can't print ${unprintable.slice(0, 5).join(" ")}. Please use letters, numbers and punctuation.` };
  if (text.length > DEDICATION_MAX_CHARS) return { text, error: `Please keep it to ${DEDICATION_MAX_CHARS} characters.` };
  if (text.split(/\s/).some((word) => word.length > 30)) return { text, error: "One of the words is too long to fit on a line." };
  if (dedicationPage(text, "").lines.length > DEDICATION_MAX_LINES) return { text, error: `Please keep it to ${DEDICATION_MAX_LINES} lines.` };
  return { text, error: null };
}
