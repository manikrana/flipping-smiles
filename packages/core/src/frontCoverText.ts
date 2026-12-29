type FrontCoverText = {
  title: string;
  subtitle: string;
  companyName: string | null;
  titlePosition: string;
  titleColor: string;
  subtitleColor: string;
  titleSize: number;
  subtitleSize: number;
  fontFamily: string;
};

/** Title and subtitle on one line, for the spine. A title that already ends in "?", "!" or "." takes no colon. */
export function spineText(title: string, subtitle: string): string {
  if (!subtitle.trim()) return title;
  return /[?!.…]\s*$/.test(title) ? `${title.trimEnd()} ${subtitle}` : `${title}: ${subtitle}`;
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

// Use the same estimated glyph widths in both renderers. In particular, a
// space or narrow letter should take less room than a full-width letter.
function estimateWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    if (/\p{Mark}/u.test(char)) continue;
    if (/[ ilIjtfr.,'’:!|]/.test(char)) width += 0.31;
    else if (/[MWmw@]/.test(char)) width += 0.89;
    else if (/[A-Z]/.test(char)) width += 0.68;
    else if (/[\u3000-\u9fff\uac00-\ud7af]|\p{Extended_Pictographic}/u.test(char)) width += 1;
    else width += 0.55;
  }
  return width;
}

function wrap(text: string, fontSize: number): string[] {
  if (!text.trim()) return [];
  const maxWidth = 88 / fontSize;
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && estimateWidth(candidate) > maxWidth) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines;
}

// The storefront, Studio and print PDF all render these same text nodes in a
// 100 × 100 front-cover viewBox. Font size and placement scale with the panel.
export function frontCoverTextSvg({
  title, subtitle, companyName, titlePosition, titleColor, subtitleColor, titleSize, subtitleSize, fontFamily,
}: FrontCoverText): string {
  const [vertical, horizontal] = titlePosition.split("-");
  const anchor = horizontal === "left" ? "start" : horizontal === "right" ? "end" : "middle";
  const x = horizontal === "left" ? 6 : horizontal === "right" ? 94 : 50;
  const titleLines = wrap(title, titleSize);
  const subtitleLines = wrap(subtitle, subtitleSize);
  const titleLineHeight = titleSize * 1.2;
  const subtitleLineHeight = subtitleSize * 1.3;
  const titleHeight = titleLines.length * titleLineHeight;
  const gap = titleLines.length && subtitleLines.length ? 1.5 : 0;
  const textHeight = titleHeight + gap + subtitleLines.length * subtitleLineHeight;
  const companyReserve = companyName ? 2.2 * 1.8 + 2.5 : 0;
  const top = vertical === "top" ? 4 : vertical === "middle" ? (100 - textHeight) / 2 : 96 - companyReserve - textHeight;

  function textLine(line: string, x: number, y: number, size: number, color: string, alignment: string) {
    const safeSize = Math.min(size, 88 / (estimateWidth(line) || 1));
    const text = escapeXml(line.replace(/f(?=[il])/gi, "$&\u200c"));
    return `<text x="${x}" y="${y}" font-size="${safeSize}" fill="${escapeXml(color)}" text-anchor="${alignment}">${text}</text>`;
  }

  return `<g font-family="${escapeXml(fontFamily)}">${[
    ...titleLines.map((line, index) => textLine(line, x, top + titleSize + index * titleLineHeight, titleSize, titleColor, anchor)),
    ...subtitleLines.map((line, index) => textLine(line, x, top + titleHeight + gap + subtitleSize + index * subtitleLineHeight, subtitleSize, subtitleColor, anchor)),
    ...(companyName ? [textLine(companyName, 50, 97.5, 2.2, "#ffffff", "middle")] : []),
  ].join("")}</g>`;
}

// The dark glow that keeps the title readable sits only behind the title
// block itself (not across the whole cover): an ellipse around the text's
// estimated bounds, a little padding on every side, in the same 100 × 100
// front-cover units as frontCoverTextSvg. Storefront, Studio and print all
// use this, so the shadow matches everywhere.
export function frontCoverTitleGlow(input: Omit<FrontCoverText, "titleColor" | "subtitleColor" | "fontFamily">): {
  cx: number; cy: number; rx: number; ry: number;
} {
  const { title, subtitle, companyName, titlePosition, titleSize, subtitleSize } = input;
  const [vertical, horizontal] = titlePosition.split("-");
  const titleLines = wrap(title, titleSize);
  const subtitleLines = wrap(subtitle, subtitleSize);
  const titleHeight = titleLines.length * titleSize * 1.2;
  const gap = titleLines.length && subtitleLines.length ? 1.5 : 0;
  const textHeight = titleHeight + gap + subtitleLines.length * subtitleSize * 1.3;
  const companyReserve = companyName ? 2.2 * 1.8 + 2.5 : 0;
  const top = vertical === "top" ? 4 : vertical === "middle" ? (100 - textHeight) / 2 : 96 - companyReserve - textHeight;

  const lineWidth = (line: string, size: number) => Math.min(88, estimateWidth(line) * Math.min(size, 88 / (estimateWidth(line) || 1)));
  const width = Math.max(10, ...titleLines.map((l) => lineWidth(l, titleSize)), ...subtitleLines.map((l) => lineWidth(l, subtitleSize)));
  const anchorX = horizontal === "left" ? 6 : horizontal === "right" ? 94 : 50;
  const centerX = horizontal === "left" ? anchorX + width / 2 : horizontal === "right" ? anchorX - width / 2 : anchorX;

  return {
    cx: centerX,
    cy: top + textHeight / 2 + titleSize * 0.15,
    rx: Math.min(60, width / 2 + 12),
    ry: Math.min(45, textHeight / 2 + 10),
  };
}
