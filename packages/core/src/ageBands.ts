export type ExtraAgeBand = "1-4" | "9-12";

export interface BookAges {
  age_min?: number | null;
  age_max?: number | null;
  /** The book's pages already have separate 1-4 versions, made from a 5-8 main picture. */
  has_small_versions?: boolean | null;
}

/**
 * A book for ages 5 and under is drawn with a 4-year-old figure from the start,
 * so its main picture fits every child it is for. Books that were already made
 * the older way (a 5-8 figure plus a 1-4 version) keep working that way.
 */
export function drawsSmallChild(book: BookAges): boolean {
  return (book.age_max ?? 12) <= 5 && !book.has_small_versions;
}

// Every other scene is drawn with a 5-8 figure. The other two age bands are paid
// edits of that picture, so a book only gets the ones its own age range needs.
// An order outside the range still works: it uses the main picture.
export function extraAgeBandsFor(book: BookAges): ExtraAgeBand[] {
  if (drawsSmallChild(book)) return [];
  const bands: ExtraAgeBand[] = [];
  if ((book.age_min ?? 1) <= 4) bands.push("1-4");
  if ((book.age_max ?? 12) >= 9) bands.push("9-12");
  return bands;
}

/** Which ages the main picture is for, as shown in Studio. */
export function mainPictureAges(book: BookAges): string {
  return drawsSmallChild(book) ? `${book.age_min ?? 1}-${book.age_max}` : "5-8";
}
