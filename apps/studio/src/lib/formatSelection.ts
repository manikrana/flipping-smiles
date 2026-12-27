import { parseRichLine } from "@kitabee/core";

export type FormatMark = "**" | "*" | "__";
export type Selection = { start: number; end: number };

const STYLE = { "**": "bold", "*": "italic", "__": "underline" } as const;

// Marks sitting right around [start, end), e.g. "**" and "*" in ***word***.
function marksAround(text: string, start: number, end: number): { inner: Selection; found: FormatMark[]; outer: Selection } {
  let s = start, e = end;
  const found: FormatMark[] = [];
  for (;;) {
    const mark = (["**", "__", "*"] as const).find((m) =>
      !found.includes(m) && s >= m.length && text.slice(s - m.length, s) === m && text.slice(e, e + m.length) === m);
    if (!mark) break;
    found.push(mark);
    s -= mark.length; e += mark.length;
  }
  return { inner: { start, end }, found, outer: { start: s, end: e } };
}

/**
 * Turns a mark on or off for the selected words. Each line is marked
 * separately (a pair must stay on one line); with nothing selected, the word
 * at the cursor is used. Returns the piece of text to replace, what to put
 * there, and what to select afterwards -- or null when there is no word.
 */
export function formatSelection(text: string, sel: Selection, mark: FormatMark):
  { replace: Selection; insert: string; select: Selection } | null {
  let { start, end } = sel;
  const isSpace = (i: number) => i < 0 || i >= text.length || /\s/.test(text[i]);

  if (start === end) {
    while (!isSpace(start - 1)) start--;
    while (!isSpace(end)) end++;
  }
  // Never cut a {{token}} in half: it would stop being swapped for the name.
  for (const m of text.matchAll(/{{\w+}}/g)) {
    const a = m.index, b = a + m[0].length;
    if (start < b && end > a) { start = Math.min(start, a); end = Math.max(end, b); }
  }
  // Work on the words, not the spaces or marks at the edges.
  const trim = (s: number, e: number) => {
    while (s < e && /[\s*_]/.test(text[s])) s++;
    while (e > s && /[\s*_]/.test(text[e - 1])) e--;
    return { start: s, end: e };
  };

  const parts: { outer: Selection; body: string; found: FormatMark[] }[] = [];
  let lineStart = 0;
  for (const line of text.split("\n")) {
    const lineEnd = lineStart + line.length;
    const { start: s, end: e } = trim(Math.max(start, lineStart), Math.min(end, lineEnd));
    if (s < e) {
      const { outer, found } = marksAround(text, s, e);
      parts.push({ outer, body: text.slice(s, e), found });
    }
    lineStart = lineEnd + 1;
  }
  if (!parts.length) return null;

  const turnOff = parts.every((p) => p.found.includes(mark));
  const from = parts[0].outer.start;
  const to = parts[parts.length - 1].outer.end;
  let insert = "";
  let cursor = from;
  let selectStart = 0, selectEnd = 0;
  parts.forEach((p, i) => {
    insert += text.slice(cursor, p.outer.start);
    // Turning on also clears the same mark inside the selection, so it stays one clean pair.
    const body = turnOff ? p.body : clearMark(p.body, mark);
    const marks = turnOff ? p.found.filter((m) => m !== mark) : [mark, ...p.found.filter((m) => m !== mark)];
    // A fixed order: "**" outside "*" reads back unambiguously.
    const ordered = (["__", "**", "*"] as const).filter((m) => marks.includes(m));
    const open = ordered.join("");
    if (i === 0) selectStart = from + insert.length + open.length;
    insert += open + body;
    selectEnd = from + insert.length;
    insert += [...ordered].reverse().join("");
    cursor = p.outer.end;
  });
  return { replace: { start: from, end: to }, insert, select: { start: selectStart, end: selectEnd } };
}

function clearMark(body: string, mark: FormatMark): string {
  const chars = parseRichLine(body);
  if (!chars.some((c) => c[STYLE[mark]])) return body;
  return body.split(/(\*\*|\*|__)/).filter((t) => t !== mark).join("");
}
