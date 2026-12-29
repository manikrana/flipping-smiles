import { cleanPageOutfit } from "./pageOutfit";

// Two story pages can show the same picture ("Same picture as page..." in
// Studio). They hold the same story_pages.image_url, so there is no extra
// column to keep in step: give either page a new picture and they part again.

/** Signed links to one file differ only after the "?". */
function filePath(url: string): string {
  return url.split("?")[0];
}

/** The earliest page before this one that shows the same picture, if any. */
export function pageWithSamePicture<T extends { page_number: number; image_url: string | null }>(
  pages: T[],
  page: { page_number: number; image_url: string | null },
): T | null {
  if (!page.image_url) return null;
  const path = filePath(page.image_url);
  return pages
    .filter((other) => other.page_number < page.page_number && other.image_url && filePath(other.image_url) === path)
    .sort((left, right) => left.page_number - right.page_number)[0] ?? null;
}

/**
 * Pages with the same key get the same finished picture in an order: same scene
 * file (after the child's age band is picked) and same outfit.
 */
export function finishedPictureKey(scenePath: string, outfit: string | null | undefined): string {
  return JSON.stringify([scenePath, cleanPageOutfit(outfit)]);
}
