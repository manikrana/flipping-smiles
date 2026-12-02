// Coordinates are percentages of the square thumbnail, shared by Studio and print.
export function getFeaturedBookTitleLayout(title: string) {
  const words = title.replace(/{{hero_name}}/g, "Hero").trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && next.length > 18) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);

  const longestLine = Math.max(1, ...lines.map((text) => text.length));
  const fontSize = Math.min(9, 88 / (longestLine * 0.8), 42 / (lines.length * 1.2));
  const lineHeight = fontSize * 1.2;
  const firstBaseline = 92 - (lines.length - 1) * lineHeight;
  return { lines, fontSize, lineHeight, firstBaseline, shadeTop: firstBaseline - fontSize - 6 };
}
