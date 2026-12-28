// Every scene is drawn once with a 5-8 figure. The other two age bands are paid
// edits of that picture, so a book only gets the ones its own age range needs.
// An order outside the range still works: it uses the 5-8 picture.
export type ExtraAgeBand = "1-4" | "9-12";

export function extraAgeBandsFor(book: { age_min?: number | null; age_max?: number | null }): ExtraAgeBand[] {
  const bands: ExtraAgeBand[] = [];
  if ((book.age_min ?? 1) <= 4) bands.push("1-4");
  if ((book.age_max ?? 12) >= 9) bands.push("9-12");
  return bands;
}
