// Bold, italic and underline inside story text. Stored as plain marks in the
// page text: **bold**, *italic*, __underline__. They can be combined, and each
// pair must open and close on the same line; a mark without a partner is
// ordinary text. Shared by the Studio (editor, previews, print) and the store.

export type RichStyle = { bold: boolean; italic: boolean; underline: boolean };
export type RichChar = RichStyle & { char: string };
export type RichRun = RichStyle & { text: string };

const MARKS = { "**": "bold", "*": "italic", "__": "underline" } as const;
type Mark = keyof typeof MARKS;

/**
 * The font weight used for **bold** words. Fredoka's own bold (700) is so thick
 * that letters close up at story size, so it uses medium. Changing a weight here
 * also needs that cut's file and widths in apps/studio (lib/bold-fonts,
 * BOLD_WIDTHS in lib/fontWidths.ts).
 */
export function storyBoldWeight(cssFamily: string): number {
  return /^['"]?fredoka['"]?\s*(,|$)/i.test(cssFamily.trim()) ? 500 : 700;
}

/** One line of text (no newlines) as styled characters, marks removed. */
export function parseRichLine(line: string): RichChar[] {
  const tokens = line.split(/(\*\*|\*|__)/);
  const on: RichStyle = { bold: false, italic: false, underline: false };
  const out: RichChar[] = [];
  const starts: number[] = [];
  let at = 0;
  for (const token of tokens) { starts.push(at); at += token.length; }
  // A mark hugs its words: "5 * 3" or "wait... * " is ordinary text.
  const opens = (i: number) => /\S/.test(line[starts[i] + tokens[i].length] ?? "");
  const closes = (i: number) => /\S/.test(line[starts[i] - 1] ?? "");
  tokens.forEach((token, i) => {
    if (i % 2 === 1) {
      const style = MARKS[token as Mark];
      const hasPartner = tokens.some((other, j) => j > i && j % 2 === 1 && other === token && closes(j));
      if (on[style] ? closes(i) : opens(i) && hasPartner) { on[style] = !on[style]; return; }
    }
    for (const char of token) out.push({ char, ...on });
  });
  return out;
}

/** Joins neighbouring characters with the same style. */
export function toRichRuns(chars: RichChar[]): RichRun[] {
  const runs: RichRun[] = [];
  for (const { char, bold, italic, underline } of chars) {
    const last = runs[runs.length - 1];
    if (last && last.bold === bold && last.italic === italic && last.underline === underline) last.text += char;
    else runs.push({ text: char, bold, italic, underline });
  }
  return runs;
}

/** Breaks one line of text into the fewest lines that fit. */
export function wrapRichLine(chars: RichChar[], fits: (line: RichChar[]) => boolean): RichChar[][] {
  const words: { space: RichChar | null; chars: RichChar[] }[] = [];
  let space: RichChar | null = null;
  let inWord = false;
  for (const c of chars) {
    if (/\s/.test(c.char)) { space = { ...c, char: " " }; inWord = false; continue; }
    if (!inWord) { words.push({ space, chars: [] }); inWord = true; }
    words[words.length - 1].chars.push(c);
  }
  const lines: RichChar[][] = [];
  let current: RichChar[] | null = null;
  for (const word of words) {
    const candidate: RichChar[] = current ? [...current, word.space!, ...word.chars] : word.chars;
    if (!current || fits(candidate)) current = candidate;
    else { lines.push(current); current = word.chars; }
  }
  if (current) lines.push(current);
  return lines;
}

/** The text as a reader sees it, for places that can't show formatting. */
export function stripRichText(text: string): string {
  return text.split("\n").map((line) => parseRichLine(line).map((c) => c.char).join("")).join("\n");
}
